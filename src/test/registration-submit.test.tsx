import { describe, it, expect, vi } from "vitest";
import React, { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { StepSixReview } from "@/components/bank/registration/StepSixReview";
import type { ApplicationFormData } from "@/components/bank/registration/types";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: any) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

const baseFormData: ApplicationFormData = {
  firstName: "Arthur",
  middleName: "",
  lastName: "Sterling",
  dateOfBirth: "1985-06-20",
  gender: "Male",
  nationality: "United Kingdom",
  countryOfResidence: "United Kingdom",
  residentialAddress: "14 Kensington Palace Gardens",
  city: "London",
  stateProvince: "Greater London",
  postalCode: "W8 4QY",
  email: "arthur@example.com",
  confirmEmail: "arthur@example.com",
  countryCallingCode: "+44",
  mobilePhone: "7911204918",
  alternativePhone: "",
  preferredContactMethod: "Email",
  emailVerified: true,
  phoneVerified: true,
  preferredAccountType: "personal_checking",
  preferredCurrency: "USD",
  employmentStatus: "Employed",
  occupation: "Director",
  sourceOfFunds: "Employment Income",
  expectedActivity: "$10,000 – $50,000 / month",
  password: "Auremont_Vault_2026!",
  confirmPassword: "Auremont_Vault_2026!",
  securityQuestions: [
    { question: "What was the name of your first school?", answer: "Eton" },
    { question: "What city were you born in?", answer: "London" },
    { question: "What was the name of your first pet?", answer: "Rex" },
  ],
  transferPin: "948172",
  confirmTransferPin: "948172",
  documentType: "passport",
  documentNumber: "UK123456",
  issuingCountry: "United Kingdom",
  documentExpiryDate: "2032-01-01",
  documentFrontUploaded: false,
  documentFrontFilename: "",
  documentBackUploaded: false,
  documentBackFilename: "",
  proofOfAddressUploaded: false,
  proofOfAddressFilename: "",
  acceptedTerms: false,
  acknowledgedPrivacy: false,
  consentedIdentityCheck: false,
  marketingConsent: false,
};

function ReviewHarness({ onSubmit }: { onSubmit: () => void }) {
  const [data, setData] = useState<ApplicationFormData>(baseFormData);
  return (
    <StepSixReview
      data={data}
      updateData={(fields) => setData((prev) => ({ ...prev, ...fields }))}
      onGoToStep={() => {}}
      onSubmit={onSubmit}
      submitting={false}
      submitError=""
    />
  );
}

describe("Account Application Review & Submit", () => {
  it("enables Submit Account Application once all mandatory consents are checked and triggers onSubmit", () => {
    const onSubmit = vi.fn();
    render(<ReviewHarness onSubmit={onSubmit} />);

    const submitBtn = screen.getByRole("button", { name: /Submit Account Application/i });
    expect(submitBtn).toBeDisabled();

    fireEvent.click(screen.getByLabelText(/General Banking Terms & Conditions/i));
    expect(submitBtn).toBeDisabled();

    fireEvent.click(screen.getByLabelText(/Auremont Trust Bank Privacy Notice/i));
    expect(submitBtn).toBeDisabled();

    fireEvent.click(screen.getByLabelText(/identity verification, AML\/KYC screening/i));
    expect(submitBtn).not.toBeDisabled();

    fireEvent.click(submitBtn);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  }, 15000);
});
