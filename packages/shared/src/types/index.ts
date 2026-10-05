export type UserStatus = "ACTIVE" | "INACTIVE" | "SUSPENDED" | "PENDING_VERIFICATION";

export type ClientCompanyStatus = "ACTIVE" | "INACTIVE" | "SUSPENDED";

export type EmploymentStatus = "ACTIVE" | "PROBATION" | "NOTICE_PERIOD" | "SUSPENDED" | "RESIGNED" | "TERMINATED";

export type CandidateStatus =
  | "SOURCED"
  | "SCREENING"
  | "INTERVIEW_SCHEDULED"
  | "SELECTED"
  | "REJECTED"
  | "ONBOARDING"
  | "HIRED";

export type DocumentOwnerType = "CANDIDATE" | "EMPLOYEE" | "CLIENT" | "INSTITUTE";

export type DocumentType =
  | "AADHAAR"
  | "PAN"
  | "BANK_PASSBOOK"
  | "PASSPORT_PHOTO"
  | "RESUME"
  | "VOTER_ID"
  | "DRIVING_LICENSE"
  | "EDUCATION_CERTIFICATE"
  | "POLICE_VERIFICATION"
  | "CLIENT_CONTRACT"
  | "ESTABLISHMENT_LICENSE"
  | "OTHER";

export type DocumentUploadStatus = "PENDING_UPLOAD" | "UPLOADED" | "VERIFIED" | "REJECTED";
