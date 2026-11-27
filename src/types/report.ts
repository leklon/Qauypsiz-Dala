export type ReportCategory =
  | "safety"
  | "lighting"
  | "roads"
  | "ecology"
  | "campus"
  | "narcograffiti"
  | "other";

export type ReportStatus = "new" | "in_progress" | "resolved";

export type UrgencyLevel = "low" | "medium" | "high" | "critical";

export type RejectionCategory =
  | "spam"
  | "not_a_violation"
  | "abusive"
  | "gibberish";

export interface AIAnalysisResult {
  isValidViolation: boolean;
  rejectionReason?: string;
  rejectionCategory?: RejectionCategory;
  category: ReportCategory;
  categoryLabel: string;
  urgency: UrgencyLevel;
  urgencyLabel: string;
  authority: string;
  authorityContact: string;
  legalReference: string;
  slaDays: number;
  title: string;
  formalAppeal: string;
  isEmergency: boolean;
  aiSource: "gemini" | "smart-engine";
}

export interface Report {
  id: string;
  title: string;
  description: string;
  lat: number;
  lng: number;
  address: string;
  category: ReportCategory;
  categoryLabel: string;
  urgency: UrgencyLevel;
  urgencyLabel: string;
  authority: string;
  authorityContact: string;
  legalReference: string;
  slaDays: number;
  formalAppeal: string;
  status: ReportStatus;
  supports: number;
  mergedCount: number;
  photoDataUrl?: string;
  resolutionPhotoDataUrl?: string;
  officialComment?: string;
  aiSource?: "gemini" | "smart-engine";
  createdAt: string;
  updatedAt: string;
}

export interface DuplicateMatch {
  report: Report;
  distanceMeters: number;
}
