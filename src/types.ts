export type ListParams = {
  top?: number;
  skip?: number;
  filter?: string;
  orderby?: string;
};

export type ShapeRecord = Record<string, unknown>;

export type Pagination = {
  totalItems?: number;
  totalPages?: number;
  pageNumber?: number;
  pageSize?: number;
};

export type ListResult<T = ShapeRecord> = {
  shapes: T[];
  pagination: Pagination;
};

export type UploadFileRequest = {
  fileName: string;
  contentType: string;
  fileSize: number;
  fileHiveId?: string;
};

export type UploadFileResult = {
  fileHiveId: string;
  uploadUrl: string;
  uploadToken: string;
  expiresOn: string;
};

export type DownloadFileResult = {
  fileHiveId: string;
  fileName: string;
  fileSize: number;
  contentType?: string;
  downloadUrl: string;
  expiresOn: string;
};

export type DownloadedFile = {
  fileHiveId: string;
  fileName: string;
  fileSize: number;
  contentType?: string;
  blob: Blob;
};

/** STANDARD accounts sign in with a password; ANONYMOUS accounts come from signInAnonymously(). */
export type SyncHiveAccountType = "STANDARD" | "ANONYMOUS";

export type SyncHiveUser = {
  /** The user's ID, from the access token's `sub` claim. */
  id: string;
  email?: string;
  name?: string;
  /** Recorded by the SDK when the session was created. */
  accountType: SyncHiveAccountType;
  /** Every claim in the access token. */
  claims: Record<string, unknown>;
  accessToken: string;
  /** Access token expiry, in milliseconds since the Unix epoch. */
  expiresAt: number;
  readonly expired: boolean;
};

/** Stable reasons the SyncHive auth service gives for failures. */
export type SyncHiveAuthErrorCode =
  | "email_already_in_use"
  | "invitation_required"
  | "invalid_redirect"
  | "invalid_confirmation"
  | "superseded_verification_link"
  | "registration_password_required"
  | "incorrect_password"
  | "invalid_password"
  | "invalid_email"
  | "account_not_found"
  | "account_email_not_verified"
  | "email_request_rate_limited"
  | "invalid_password_reset_link"
  | "superseded_password_reset_link"
  | "used_password_reset_link"
  | "expired_password_reset_link"
  | "invalid_email_change_link"
  | "superseded_email_change_link"
  | "used_email_change_link"
  | "expired_email_change_link"
  /** Thrown by the SDK, before any request, when a method needs a signed-in user. */
  | "not_authenticated"
  // Keeps codes the server adds later assignable without losing autocomplete.
  | (string & {});

/** Thrown by the auth methods. */
export type SyncHiveAuthError = Error & {
  status: number;
  code?: SyncHiveAuthErrorCode;
};

export type AuthState = {
  user: SyncHiveUser | null;
  isAuthenticated: boolean;
};

export type AuthStateChangeTrigger = "authenticated" | "unauthenticated";

export type AuthStateChangeListener = (
  state: AuthState,
  trigger: AuthStateChangeTrigger,
) => void;

export type AuthStateChangeUnsubscribe = () => void;

export type FetchLike = typeof fetch;

export type SynchiveClientOptions = {
  publishableKey: string;
  storage?: Storage;
  fetch?: FetchLike;
};

/** Resolved from current assignments in the App Registration default Role's Scope. */
export type AppUserManagementPermission = "NONE" | "VIEW" | "EDIT";

export type SyncHivePermissionPolicy = {
  id: number;
  name: string;
};
export type SyncHivePermissionRole = {
  id: number;
  name: string;
};
export type SyncHivePermissions = {
  appUserManagementPermission: AppUserManagementPermission;
  roles: SyncHivePermissionRole[];
  policies: SyncHivePermissionPolicy[];
};

export type SyncHiveAccountStatus =
  | "DRAFT"
  | "INVITED"
  | "UNVERIFIED"
  | "ENABLED"
  | "DISABLED"
  | "REMOVED";

export type SyncHiveAccount = {
  /** Unique ID of the App User account. */
  hiveId: string;
  accountType: SyncHiveAccountType;
  /** Always null for anonymous accounts. */
  email: string | null;
  /** RFC 3339 email verification timestamp. Always null for anonymous accounts. */
  verifiedAt: string | null;
  status: SyncHiveAccountStatus;
};

export type SyncHiveAccountResponse = SyncHivePermissions & {
  account: SyncHiveAccount;
};

export type EmailChangeRequest = {
  currentPassword: string;
  newEmail: string;
  /** Must match one of the app's allowed URLs. */
  verificationPageUrl: string;
};

export type EmailChangeRequestResult = { status: "VERIFICATION_REQUIRED" };

export type EmailChangeConfirmation = {
  /** The sh_email_change_token query parameter from the verification email. */
  token: string;
};

export type EmailChangeConfirmationResult = {
  status: "EMAIL_CHANGED";
  requiresSignIn: true;
};

export type AccountDeletion = {
  /** Required for standard accounts. Anonymous accounts can be deleted without one. */
  currentPassword?: string;
};

export type AppUserRole = {
  id: number;
  name: string;
  scopeId: number;
  scopeName: string;
};
export type AppUser = {
  /** Encoded account Hive ID, not a raw numeric ID or the owning Hive identifier. */
  hiveId: string;
  /** PUBLIC is the Hive's shared public account. It can't be changed or removed. */
  accountType: SyncHiveAccountType | "PUBLIC";
  /** Removed accounts are permanently unavailable and have no roles. */
  status: SyncHiveAccountStatus;
  /** Assignments visible in this App Registration's Scope. */
  roles: AppUserRole[];
};
export type AppUserListParams = {
  /** Maximum users per page: 1–1000, default 10. */
  top?: number;
  /** Number of matching users to skip, default 0. Independent of top. */
  skip?: number;
  /**
   * Filter by status using eq/ne with DRAFT, INVITED, UNVERIFIED, ENABLED, DISABLED or REMOVED,
   * by accountType using eq/ne with STANDARD, ANONYMOUS or PUBLIC, by hiveId using eq/ne,
   * or by case-insensitive contains(email,'text'). Combine with and/or and parentheses.
   * Double apostrophes to escape them; email search text is limited to 320 characters.
   * Role-member lists always exclude removed accounts.
   */
  filter?: string;
  /**
   * Comma-separated sort order by hiveId, email, accountType or status, each with optional asc or desc,
   * e.g. "accountType asc,email desc". Defaults to email, then hiveId.
   */
  orderby?: string;
};
export type AppUserCollection = {
  value: AppUser[];
  /** Total number of matching users across all pages. */
  count: number;
  /** Server-provided next-page URL. The SDK does not fetch it automatically. */
  nextLink?: string;
};
export type AppUserCreate = { email: string };
export type AppUserInvitation = {
  /** The sign-up page linked from the invitation email. */
  registrationPageUrl: string;
};
/** Use removeAppUser() to remove an account. */
export type AppUserUpdate = { status: "ENABLED" | "DISABLED" };
export type SyncHiveRoleAssignment = { id: number; name: string };

export type AppManagementRole = {
  id: number;
  name: string;
  description: string;
  scopeId: number;
  isDefault: boolean;
  appUserManagementPermission: AppUserManagementPermission;
  isProtected: boolean;
};
export type AppRoleListParams = {
  /** Maximum roles per page: 1–1000, default 10. */
  top?: number;
  /** Number of matching roles to skip, default 0. Independent of top. */
  skip?: number;
  /** Case-insensitive contains(name,'text'); double apostrophes to escape them. Search text is limited to 320 characters. */
  filter?: string;
};
export type AppRoleCollection = {
  value: AppManagementRole[];
  /** Total number of matching roles across all pages. */
  count: number;
  /** Server-provided next-page URL. The SDK does not fetch it automatically. */
  nextLink?: string;
};

/** HTTP failure returned by getAccount(), getPermissions(), or the App User management APIs. */
export class SyncHiveManagementError extends Error {
  readonly status: number;
  readonly title?: string;
  readonly detail?: string;
  readonly code?: string;

  constructor(
    message: string,
    problem: { status: number; title?: string; detail?: string; code?: string },
  ) {
    super(message);
    this.name = "SyncHiveManagementError";
    this.status = problem.status;
    this.title = problem.title;
    this.detail = problem.detail;
    this.code = problem.code;
  }
}
