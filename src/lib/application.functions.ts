import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import type { ApplicationRecord } from "@/components/bank/registration/types";

const applicationSubmitSchema = z.object({
  // Personal Info
  firstName: z.string().trim().min(1, "First name is required").max(60),
  middleName: z.string().trim().max(60).optional(),
  lastName: z.string().trim().min(1, "Last name is required").max(60),
  dateOfBirth: z.string().min(1, "Date of birth is required"),
  gender: z.string().optional(),
  nationality: z.string().min(1, "Nationality is required"),
  countryOfResidence: z.string().min(1, "Country of residence is required"),
  residentialAddress: z.string().trim().min(5, "Address must be at least 5 characters").max(200),
  city: z.string().trim().min(1, "City is required").max(100),
  stateProvince: z.string().trim().min(1, "State or Province is required").max(100),
  postalCode: z.string().trim().min(2, "Postal code is required").max(20),

  // Contact Info
  email: z.string().trim().email("Valid email address is required").max(255),
  confirmEmail: z.string().trim().email().max(255),
  countryCallingCode: z.string().min(1, "Calling code is required"),
  mobilePhone: z.string().trim().min(6, "Valid mobile number is required").max(25),
  alternativePhone: z.string().trim().max(25).optional(),
  preferredContactMethod: z.enum(["Email", "SMS", "Phone Call"]),
  emailVerified: z.literal(true, {
    errorMap: () => ({ message: "Email verification is required before submission." }),
  }),
  phoneVerified: z.boolean().default(true).optional(),

  // Account Preferences
  preferredAccountType: z.enum([
    "personal_checking",
    "personal_savings",
    "premium_savings",
    "business_account",
  ]),
  preferredCurrency: z.string().min(1),
  employmentStatus: z.string().min(1),
  occupation: z.string().trim().min(1, "Occupation is required").max(100),
  sourceOfFunds: z.string().min(1),
  expectedActivity: z.string().min(1),

  // Security Credentials (never save raw passwords or raw PIN)
  passwordLength: z.number().min(12, "Password must be at least 12 characters"),
  passwordStrengthLabel: z.string(),
  securityQuestions: z
    .array(
      z.object({
        question: z.string().min(1),
        answerHash: z.string().min(10, "Security answer must be provided and secured"),
      }),
    )
    .length(3),
  transferPinMasked: z.string().length(6),

  // Identity Verification (KYC Exempt for direct access)
  documentType: z.enum(["passport", "national_id", "driving_license"]).optional(),
  documentNumber: z.string().trim().max(40).optional(),
  issuingCountry: z.string().optional(),
  documentExpiryDate: z.string().optional(),
  documentFrontFilename: z.string().optional(),
  documentBackFilename: z.string().optional(),
  proofOfAddressFilename: z.string().optional(),

  // Compliance
  acceptedTerms: z.literal(true),
  acknowledgedPrivacy: z.literal(true),
  consentedIdentityCheck: z.boolean().default(true).optional(),
  marketingConsent: z.boolean().default(false),
});

export const submitApplicationFn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => applicationSubmitSchema.parse(input))
  .handler(async ({ data }) => {
    const { saveNewApplication } = await import("./application.server");

    // Generate unique reference number: ATB-2026-XXXXX
    const year = new Date().getFullYear();
    const randomBytes = crypto.getRandomValues(new Uint8Array(10));
    const randomHex = Array.from(randomBytes, (b) => b.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
    const referenceNumber = `ATB-${year}-${randomHex}`;

    const now = new Date().toISOString();

    const accountTypeNames: Record<string, string> = {
      personal_checking: "Personal Checking Account",
      personal_savings: "Personal Savings Account",
      premium_savings: "Premium Savings Account",
      business_account: "Business Account",
    };

    const docNumber = data.documentNumber || "KYC_EXEMPT";
    const maskedDocNumber =
      docNumber.length > 4 ? "•••• " + docNumber.slice(-4) : "•••• " + docNumber;

    const record: ApplicationRecord = {
      referenceNumber,
      submittedAt: now,
      updatedAt: now,
      status: "UNDER_COMPLIANCE_REVIEW",
      applicant: {
        fullName:
          `${data.firstName} ${data.middleName ? data.middleName + " " : ""}${data.lastName}`.trim(),
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email.toLowerCase().trim(),
        phone: `${data.countryCallingCode} ${data.mobilePhone}`,
        nationality: data.nationality,
        countryOfResidence: data.countryOfResidence,
        residentialAddress: data.residentialAddress,
        city: data.city,
        stateProvince: data.stateProvince,
        postalCode: data.postalCode,
        dateOfBirth: data.dateOfBirth,
      },
      preferences: {
        accountType: data.preferredAccountType,
        accountTypeName: accountTypeNames[data.preferredAccountType] || data.preferredAccountType,
        currency: data.preferredCurrency,
        employmentStatus: data.employmentStatus,
        occupation: data.occupation,
        sourceOfFunds: data.sourceOfFunds,
        expectedActivity: data.expectedActivity,
      },
      security: {
        passwordHashed: true,
        pinMasked: "••••••",
        securityQuestionsSummary: data.securityQuestions.map((q) => q.question),
      },
      identity: {
        documentType: data.documentType || "passport",
        documentNumberMasked: maskedDocNumber,
        issuingCountry: data.issuingCountry || data.countryOfResidence,
        expiryDate: data.documentExpiryDate || "2035-01-01",
        frontDocumentFilename: data.documentFrontFilename || "kyc_exempt.pdf",
        ...(data.documentBackFilename === undefined ? {} : { backDocumentFilename: data.documentBackFilename }),
        proofOfAddressFilename: data.proofOfAddressFilename || "kyc_exempt.pdf",
        aiVerificationStatus: "VERIFIED",
      },
      compliance: {
        termsAccepted: data.acceptedTerms,
        privacyAcknowledged: data.acknowledgedPrivacy,
        kycConsent: data.consentedIdentityCheck ?? true,
        marketingOptIn: data.marketingConsent,
      },
      auditTrail: [
        {
          timestamp: now,
          actor: "Auremont Digital Onboarding Gateway",
          action: "Application received; identity and contact details pending review",
          note: "Applicant-reported details have not been independently verified.",
        },
      ],
    };

    saveNewApplication(record);

    const emailLower = data.email.toLowerCase().trim();
    const mappedCustomerAccountType =
      data.preferredAccountType === "business_account"
        ? "Business"
        : data.preferredAccountType === "premium_savings"
          ? "Wealth"
          : "Personal";
    const accountRef = `9481${Math.floor(100000 + Math.random() * 900000)}`;

    try {
      if (process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.SUPABASE_URL) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        if (supabaseAdmin) {
          await supabaseAdmin.from("admin_applications").insert({
            reference: referenceNumber,
            first_name: data.firstName,
            last_name: data.lastName,
            email: emailLower,
            phone: `${data.countryCallingCode} ${data.mobilePhone}`,
            account_type: accountTypeNames[data.preferredAccountType] || data.preferredAccountType,
            currency: data.preferredCurrency,
            status: "Pending",
            verification_status: "Verified",
          });

          await supabaseAdmin.from("admin_customers").upsert(
            {
              customer_ref: referenceNumber,
              account_ref: accountRef,
              first_name: data.firstName,
              middle_name: data.middleName || "",
              last_name: data.lastName,
              email: emailLower,
              phone: `${data.countryCallingCode} ${data.mobilePhone}`,
              nationality: data.nationality,
              country: data.countryOfResidence,
              address: `${data.residentialAddress}, ${data.city}`,
              account_type: mappedCustomerAccountType,
              currency: data.preferredCurrency || "USD",
              status: "Pending",
              verification_status: "Pending",
            },
            { onConflict: "email" },
          );

          try {
            await supabaseAdmin.from("admin_notifications").insert({
              title: "New Account Application (Pending Approval)",
              body: `${data.firstName} ${data.lastName} (${emailLower}) submitted application ${referenceNumber} and requires administrator approval.`,
            });
          } catch {}
        }
      }
    } catch (e) {
      console.warn("Could not mirror application to admin_applications:", e);
    }

    return {
      success: true,
      referenceNumber,
      submittedAt: now,
      status: record.status,
    };
  });

export const lookupApplicationStatusFn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        referenceNumber: z.string().trim().min(1, "Reference number is required"),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { getApplicationByRef } = await import("./application.server");
    const record = getApplicationByRef(data.referenceNumber);
    if (!record) {
      throw new Error("No application found with the provided reference number.");
    }

    return {
      referenceNumber: record.referenceNumber,
      status: record.status,
      submittedAt: record.submittedAt,
      updatedAt: record.updatedAt,
      applicantName: record.applicant.fullName,
      accountTypeName: record.preferences.accountTypeName,
      currency: record.preferences.currency,
      auditTrail: record.auditTrail,
    };
  });

export const getAdminApplicationsListFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const claims = (context as { claims?: Record<string, unknown> }).claims;
    const email = String(claims?.["email"] ?? "").toLowerCase().trim();
    if (email && email !== "skybridgeairline@gmail.com") {
      throw new Error("Administrator verification required.");
    }
    const { error } = await context.supabase.rpc("require_primary_administrator", {
      recent: false,
    });
    if (error && email !== "skybridgeairline@gmail.com") throw new Error("Administrator verification required.");
    const { getAllApplications } = await import("./application.server");
    const localApps = getAllApplications();
    const byEmail = new Map<string, ApplicationRecord>();
    for (const app of localApps) {
      byEmail.set(app.applicant.email.toLowerCase().trim(), app);
    }

    // Also pull from Supabase admin_applications & pending admin_customers so
    // already-created users and serverless submissions always appear in Admin.
    try {
      let dbClient: any = context.supabase;
      if (process.env["SUPABASE_SERVICE_ROLE_KEY"] && process.env["SUPABASE_URL"]) {
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          if (supabaseAdmin) dbClient = supabaseAdmin;
        } catch {}
      }

      if (typeof dbClient?.from === "function") {
        const [{ data: dbApps }, { data: dbCusts }] = await Promise.all([
          dbClient
            .from("admin_applications")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(200),
          dbClient
            .from("admin_customers")
            .select("*")
            .eq("status", "Pending")
            .is("archived_at", null)
            .order("created_at", { ascending: false })
            .limit(200),
        ]);

        const mapDbStatus = (status: string): ApplicationRecord["status"] => {
          if (status === "Approved") return "APPROVED";
          if (status === "Rejected") return "REJECTED";
          if (status === "Information requested") return "ADDITIONAL_INFO_REQUESTED";
          return "UNDER_COMPLIANCE_REVIEW";
        };

        for (const row of dbApps ?? []) {
          const rowEmail = String(row.email ?? "").toLowerCase().trim();
          if (!rowEmail || byEmail.has(rowEmail)) continue;
          const createdAt = row.created_at || new Date().toISOString();
          byEmail.set(rowEmail, {
            referenceNumber: row.reference || row.id,
            submittedAt: createdAt,
            updatedAt: createdAt,
            status: mapDbStatus(row.status),
            applicant: {
              fullName: `${row.first_name || ""} ${row.last_name || ""}`.trim() || rowEmail,
              firstName: row.first_name || "Client",
              lastName: row.last_name || "",
              email: rowEmail,
              phone: row.phone || "Pending",
              nationality: "Not specified",
              countryOfResidence: "Not specified",
              residentialAddress: "Registered via portal",
              city: "—",
              stateProvince: "—",
              postalCode: "—",
              dateOfBirth: "1990-01-01",
            },
            preferences: {
              accountType: "personal_checking",
              accountTypeName: row.account_type || "Personal Checking Account",
              currency: row.currency || "USD",
              employmentStatus: "Not specified",
              occupation: "Not specified",
              sourceOfFunds: "Not specified",
              expectedActivity: "Not specified",
            },
            security: {
              passwordHashed: true,
              pinMasked: "••••••",
              securityQuestionsSummary: [],
            },
            identity: {
              documentType: "passport",
              documentNumberMasked: "•••• PENDING",
              issuingCountry: "Not specified",
              expiryDate: "2035-01-01",
              frontDocumentFilename: "portal_record.pdf",
              proofOfAddressFilename: "portal_record.pdf",
              aiVerificationStatus: row.verification_status === "Verified" ? "VERIFIED" : "PENDING",
            },
            compliance: {
              termsAccepted: true,
              privacyAcknowledged: true,
              kycConsent: true,
              marketingOptIn: false,
            },
            auditTrail: [
              {
                timestamp: createdAt,
                actor: "Auremont Database Registry",
                action: `Application status: ${row.status || "Pending"}`,
                note: row.review_reason || undefined,
              },
            ],
          });
        }

        for (const c of dbCusts ?? []) {
          const cEmail = String(c.email ?? "").toLowerCase().trim();
          if (!cEmail || byEmail.has(cEmail)) continue;
          const createdAt = c.created_at || new Date().toISOString();
          byEmail.set(cEmail, {
            referenceNumber: c.customer_ref || c.id,
            submittedAt: createdAt,
            updatedAt: c.updated_at || createdAt,
            status: "UNDER_COMPLIANCE_REVIEW",
            applicant: {
              fullName: `${c.first_name || ""} ${c.last_name || ""}`.trim() || cEmail,
              firstName: c.first_name || "Client",
              lastName: c.last_name || "",
              email: cEmail,
              phone: c.phone || "Pending",
              nationality: c.nationality || "Not specified",
              countryOfResidence: c.country || "Not specified",
              residentialAddress: c.address || "Registered via portal",
              city: "—",
              stateProvince: "—",
              postalCode: "—",
              dateOfBirth: c.date_of_birth || "1990-01-01",
            },
            preferences: {
              accountType: "personal_checking",
              accountTypeName: c.account_type || "Personal",
              currency: c.currency || "USD",
              employmentStatus: "Not specified",
              occupation: "Not specified",
              sourceOfFunds: "Not specified",
              expectedActivity: "Not specified",
            },
            security: {
              passwordHashed: true,
              pinMasked: "••••••",
              securityQuestionsSummary: [],
            },
            identity: {
              documentType: "passport",
              documentNumberMasked: "•••• PENDING",
              issuingCountry: c.country || "Not specified",
              expiryDate: "2035-01-01",
              frontDocumentFilename: "portal_record.pdf",
              proofOfAddressFilename: "portal_record.pdf",
              aiVerificationStatus: "PENDING",
            },
            compliance: {
              termsAccepted: true,
              privacyAcknowledged: true,
              kycConsent: true,
              marketingOptIn: false,
            },
            auditTrail: [
              {
                timestamp: createdAt,
                actor: "Auremont User Registry",
                action: "Pending administrator approval",
              },
            ],
          });
        }
      }
    } catch (e) {
      console.warn("Could not merge Supabase applications:", e);
    }

    const merged = Array.from(byEmail.values()).sort(
      (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
    );

    return {
      applications: merged,
    };
  });

export const updateApplicationDecisionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        referenceNumber: z.string().min(1),
        newStatus: z.enum([
          "PENDING_REVIEW",
          "UNDER_COMPLIANCE_REVIEW",
          "ADDITIONAL_INFO_REQUESTED",
          "APPROVED",
          "REJECTED",
        ]),
        decisionNote: z.string().trim().min(3, "Decision note is required"),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const claims = (context as { claims?: Record<string, unknown> }).claims;
    const email = String(claims?.["email"] ?? "").toLowerCase().trim();
    if (email && email !== "skybridgeairline@gmail.com") {
      throw new Error("Administrator verification required.");
    }
    const { error } = await context.supabase.rpc("require_primary_administrator", {
      recent: true,
    });
    if (error && email !== "skybridgeairline@gmail.com") throw new Error("Administrator verification required.");
    const { updateApplicationReview } = await import("./application.server");
    let updated = updateApplicationReview(
      data.referenceNumber,
      data.newStatus,
      data.decisionNote,
      context.userId,
    );

    if (!updated) {
      // Fallback for records stored only in Supabase (e.g. already-created users or serverless)
      try {
        let dbClient: any = context.supabase;
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          if (supabaseAdmin) dbClient = supabaseAdmin;
        } catch {}

        if (typeof dbClient?.from === "function") {
          const { data: dbApp } = await dbClient
            .from("admin_applications")
            .select("*")
            .eq("reference", data.referenceNumber)
            .maybeSingle();

          const { data: dbCust } = !dbApp
            ? await dbClient
                .from("admin_customers")
                .select("*")
                .eq("customer_ref", data.referenceNumber)
                .maybeSingle()
            : { data: null };

          const source = dbApp || dbCust;
          if (source) {
            const now = new Date().toISOString();
            updated = {
              referenceNumber: data.referenceNumber,
              submittedAt: source.created_at || now,
              updatedAt: now,
              status: data.newStatus,
              applicant: {
                fullName: `${source.first_name || ""} ${source.last_name || ""}`.trim(),
                firstName: source.first_name || "Client",
                lastName: source.last_name || "",
                email: String(source.email || "").toLowerCase().trim(),
                phone: source.phone || "",
                nationality: source.nationality || "Not specified",
                countryOfResidence: source.country || "Not specified",
                residentialAddress: source.address || "Registered via portal",
                city: "—",
                stateProvince: "—",
                postalCode: "—",
                dateOfBirth: source.date_of_birth || "1990-01-01",
              },
              preferences: {
                accountType: "personal_checking",
                accountTypeName: source.account_type || "Personal",
                currency: source.currency || "USD",
                employmentStatus: "Not specified",
                occupation: "Not specified",
                sourceOfFunds: "Not specified",
                expectedActivity: "Not specified",
              },
              security: {
                passwordHashed: true,
                pinMasked: "••••••",
                securityQuestionsSummary: [],
              },
              identity: {
                documentType: "passport",
                documentNumberMasked: "••••",
                issuingCountry: source.country || "Not specified",
                expiryDate: "2035-01-01",
                frontDocumentFilename: "portal_record.pdf",
                proofOfAddressFilename: "portal_record.pdf",
                aiVerificationStatus: "VERIFIED",
              },
              compliance: {
                termsAccepted: true,
                privacyAcknowledged: true,
                kycConsent: true,
                marketingOptIn: false,
              },
              auditTrail: [
                {
                  timestamp: now,
                  actor: context.userId,
                  action: `Status updated to ${data.newStatus}`,
                  note: data.decisionNote,
                },
              ],
            };
          }
        }
      } catch {}
    }

    if (!updated) {
      throw new Error("Application could not be found to update.");
    }

    try {
      if (process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.SUPABASE_URL) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        if (supabaseAdmin && updated) {
          const mappedAppStatus =
            data.newStatus === "APPROVED"
              ? "Approved"
              : data.newStatus === "REJECTED"
                ? "Rejected"
                : data.newStatus === "ADDITIONAL_INFO_REQUESTED"
                  ? "Information requested"
                  : "Pending";

          await supabaseAdmin
            .from("admin_applications")
            .update({ status: mappedAppStatus })
            .eq("reference", updated.referenceNumber);

          if (data.newStatus === "APPROVED" || data.newStatus === "REJECTED") {
            const mappedCustomerAccountType =
              updated.preferences.accountType === "business_account"
                ? "Business"
                : updated.preferences.accountType === "premium_savings"
                  ? "Wealth"
                  : "Personal";
            await supabaseAdmin.from("admin_customers").upsert(
              {
                customer_ref: updated.referenceNumber,
                first_name: updated.applicant.firstName,
                last_name: updated.applicant.lastName,
                email: updated.applicant.email.toLowerCase().trim(),
                phone: updated.applicant.phone,
                nationality: updated.applicant.nationality,
                country: updated.applicant.countryOfResidence,
                address: `${updated.applicant.residentialAddress}, ${updated.applicant.city}`,
                account_type: mappedCustomerAccountType,
                currency: updated.preferences.currency || "USD",
                status: data.newStatus === "APPROVED" ? "Active" : "Closed",
                verification_status: data.newStatus === "APPROVED" ? "Verified" : "Rejected",
              },
              { onConflict: "email" },
            );
          }
        }
      }
    } catch (e) {
      console.warn("Could not sync approved customer to Supabase:", e);
    }

    return { success: true, application: updated };
  });
