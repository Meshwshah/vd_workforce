import { describe, it, expect } from "vitest";
import {
  maskAadhaar,
  maskPan,
  maskBankAccount,
  maskPhone,
  maskEmail,
} from "@vd/shared";

describe("Sensitive Data Masking Baseline", () => {
  it("masks 12-digit Aadhaar to show only last 4 digits", () => {
    // Synthetic Aadhaar numbers only
    const sample = "999912345678";
    const masked = maskAadhaar(sample);
    expect(masked).toBe("XXXX-XXXX-5678");
    expect(masked).not.toContain("99991234");
  });

  it("handles spaced/hyphenated Aadhaar formatting before masking", () => {
    const sample = "9999 1234 5678";
    const masked = maskAadhaar(sample);
    expect(masked).toBe("XXXX-XXXX-5678");
  });

  it("masks 10-character PAN to show only last 5 characters", () => {
    // Synthetic PAN format
    const sample = "ABCDE1234F";
    const masked = maskPan(sample);
    expect(masked).toBe("XXXXX1234F");
    expect(masked).not.toContain("ABCDE");
  });

  it("masks bank account number preserving only last 4 digits", () => {
    // Synthetic bank account
    const sample = "1234567890123456";
    const masked = maskBankAccount(sample);
    expect(masked).toBe("XXXXXXXXXXXX3456");
    expect(masked).not.toContain("123456789012");
  });

  it("masks 10-digit mobile phone to show only last 4 digits", () => {
    const sample = "9876543210";
    const masked = maskPhone(sample);
    expect(masked).toBe("XXXXXX3210");
    expect(masked).not.toContain("987654");
  });

  it("masks email to obscure username while keeping domain intact", () => {
    const sample = "employee.test@vdworkforce.com";
    const masked = maskEmail(sample);
    expect(masked).toBe("e***t@vdworkforce.com");
    expect(masked).not.toContain("employee.test");
  });

  it("handles null and empty values gracefully", () => {
    expect(maskAadhaar(null)).toBe("");
    expect(maskPan(undefined)).toBe("");
    expect(maskBankAccount("")).toBe("");
    expect(maskPhone(null)).toBe("");
    expect(maskEmail(undefined)).toBe("");
  });
});
