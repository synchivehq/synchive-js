import {
  getAuthBaseUrl,
  normalizeBase64,
  type ParsedPublishableKey,
} from "../publishableKey";
import type {
  FetchLike,
  SyncHiveAccountType,
  SyncHiveAuthError,
  SyncHiveUser,
  EmailChangeRequest,
  EmailChangeRequestResult,
  EmailChangeConfirmation,
  EmailChangeConfirmationResult,
  AccountDeletion,
} from "../types";

export type PasswordCredentials = {
  email: string;
  password: string;
};

export type PasswordSignUp = PasswordCredentials & {
  /** The app's email confirmation page. Must exactly match one of the app's allowed URLs. */
  verificationPageUrl: string;
};

export type VerificationResend = {
  email: string;
  /** The app's email confirmation page. Must exactly match one of the app's allowed URLs. */
  verificationPageUrl: string;
};

export type RegistrationCompletion = {
  /** The sh_verification_token query parameter from the verification email link. */
  token: string;
  /** The password the user signed up with. Only needed when the server returns registration_password_required. */
  password?: string;
};

export type PasswordChange = {
  currentPassword: string;
  newPassword: string;
};

export type PasswordResetRequest = {
  email: string;
  /** The app's reset form page. Must exactly match one of the app's allowed URLs. */
  passwordResetPageUrl: string;
};

export type PasswordResetCompletion = {
  /** The sh_password_reset_token query parameter from the reset email link. */
  token: string;
  newPassword: string;
};

type Tokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
};

type PendingRegistration = {
  registrationSessionToken: string;
  registrationSessionExpiresIn: number;
};

/** Proof that this browser started the sign-up, so confirming doesn't need the password. */
type Registration = {
  token: string;
  /** Milliseconds since the Unix epoch. */
  expiresAt: number;
};

type AuthProblem = {
  title?: string;
  detail?: string;
  code?: string;
};

type Session = {
  accessToken: string;
  refreshToken: string;
  /** Milliseconds since the Unix epoch. */
  expiresAt: number;
  claims: Record<string, unknown>;
  accountType: SyncHiveAccountType;
};

const REFRESH_MARGIN_SECONDS = 30;
const PUBLISHABLE_KEY_PATHS = new Set([
  "/sign-in/password",
  "/sign-in/anonymous",
  "/refresh",
  "/sign-up/password",
  "/verification/resend",
  "/password/change",
  "/password/reset/request",
  "/email/change/request",
  "/email/change/confirm",
  "/account/delete",
]);

/** Email and password sign-in, with sessions kept in storage and refreshed before expiry. */
export class PasswordAuth {
  private readonly publishableKey: string;
  private readonly authBaseUrl: string;
  private readonly storage: Storage;
  private readonly storageKey: string;
  private readonly registrationStorageKey: string;
  private readonly fetchFn: FetchLike;
  private readonly listeners = new Set<(user: SyncHiveUser | null) => void>();
  private refreshPromise?: Promise<Session | null>;
  private sessionOperation: Promise<void> = Promise.resolve();
  private refreshTimer?: ReturnType<typeof setTimeout>;

  constructor(input: {
    publishableKey: string;
    parsed: ParsedPublishableKey;
    storage: Storage;
    fetchFn: FetchLike;
  }) {
    this.publishableKey = input.publishableKey;
    this.authBaseUrl = getAuthBaseUrl(input.parsed);
    this.storage = input.storage;
    this.storageKey = `synchive.session:${input.publishableKey}`;
    this.registrationStorageKey = `synchive.registration:${input.publishableKey}`;
    this.fetchFn = input.fetchFn;
  }

  async init(): Promise<void> {
    // A failed refresh keeps the stored session; the next request retries it.
    await this.getFreshSession().catch(() => undefined);
    this.scheduleRefresh(this.readSession());
  }

  async signInWithPassword(credentials: PasswordCredentials): Promise<void> {
    await this.withSessionLock(async () => {
      const response = await this.authRequest("/sign-in/password", credentials);
      this.setSession(
        sessionFromTokens(
          await this.readAuthResponse<Tokens>(response),
          "STANDARD",
        ),
      );
    });
  }

  /** Creates a new anonymous account on every call and replaces any stored session. */
  async signInAnonymously(): Promise<void> {
    await this.withSessionLock(async () => {
      const response = await this.authRequest("/sign-in/anonymous");
      this.setSession(
        sessionFromTokens(
          await this.readAuthResponse<Tokens>(response),
          "ANONYMOUS",
        ),
      );
    });
  }

  async signUpWithPassword({
    email,
    password,
    verificationPageUrl,
  }: PasswordSignUp): Promise<void> {
    const response = await this.authRequest("/sign-up/password", {
      email,
      password,
      options: { emailRedirectTo: verificationPageUrl },
    });
    const pending = await this.readAuthResponse<PendingRegistration>(response);
    const registration: Registration = {
      token: pending.registrationSessionToken,
      expiresAt: Date.now() + pending.registrationSessionExpiresIn * 1000,
    };
    this.storage.setItem(
      this.registrationStorageKey,
      JSON.stringify(registration),
    );
  }

  async resendVerification({
    email,
    verificationPageUrl,
  }: VerificationResend): Promise<void> {
    const response = await this.authRequest("/verification/resend", {
      email,
      options: { emailRedirectTo: verificationPageUrl },
    });
    await this.readAuthResponse<void>(response);
  }

  async completeRegistration({
    token,
    password,
  }: RegistrationCompletion): Promise<void> {
    await this.withSessionLock(async () => {
      const response = await this.authRequest("/confirm", {
        token,
        registrationSessionToken: this.readRegistration()?.token,
        password,
      });
      const tokens = await this.readAuthResponse<Tokens>(response);
      this.storage.removeItem(this.registrationStorageKey);
      this.setSession(sessionFromTokens(tokens, "STANDARD"));
    });
  }

  async signOut(): Promise<void> {
    try {
      // Refresh an expired access token first so the server can revoke the session.
      const session = await this.getFreshSession();
      if (!session) return;
      const response = await this.authRequest(
        "/logout",
        undefined,
        session.accessToken,
      );
      if (response.status !== 401) await this.readAuthResponse<void>(response);
    } finally {
      this.setSession(null);
    }
  }

  async changePassword(change: PasswordChange): Promise<void> {
    const session = await this.getAuthenticatedSession();
    const response = await this.authRequest(
      "/password/change",
      change,
      session.accessToken,
    );
    await this.readAuthResponse<void>(response);
  }

  async requestPasswordReset({
    email,
    passwordResetPageUrl,
  }: PasswordResetRequest): Promise<void> {
    const response = await this.authRequest("/password/reset/request", {
      email,
      options: { passwordResetPageUrl },
    });
    await this.readAuthResponse<void>(response);
  }

  async completePasswordReset(
    completion: PasswordResetCompletion,
  ): Promise<void> {
    const response = await this.authRequest("/password/reset", completion);
    await this.readAuthResponse<void>(response);
  }

  async requestEmailChange({
    currentPassword,
    newEmail,
    verificationPageUrl,
  }: EmailChangeRequest): Promise<EmailChangeRequestResult> {
    const session = await this.getAuthenticatedSession();
    const response = await this.authRequest(
      "/email/change/request",
      {
        currentPassword,
        newEmail,
        options: { emailRedirectTo: verificationPageUrl },
      },
      session.accessToken,
    );
    return this.readAuthResponse<EmailChangeRequestResult>(response);
  }

  async confirmEmailChange(
    completion: EmailChangeConfirmation,
  ): Promise<EmailChangeConfirmationResult> {
    const session = await this.getAuthenticatedSession();
    return this.withSessionLock(async () => {
      const response = await this.authRequest(
        "/email/change/confirm",
        completion,
        session.accessToken,
      );
      const result =
        await this.readAuthResponse<EmailChangeConfirmationResult>(response);
      this.clearRevokedSession(session);
      return result;
    });
  }

  async deleteAccount(request: AccountDeletion = {}): Promise<void> {
    const session = await this.getAuthenticatedSession();
    await this.withSessionLock(async () => {
      const response = await this.authRequest(
        "/account/delete",
        request,
        session.accessToken,
      );
      await this.readAuthResponse<void>(response);
      this.clearRevokedSession(session);
    });
  }

  private clearRevokedSession(session: Session): void {
    const current = this.readSession();
    // Revocation covers every session for this account.
    if (
      current?.accessToken === session.accessToken ||
      (typeof session.claims.sub === "string" &&
        current?.claims.sub === session.claims.sub)
    ) {
      this.setSession(null);
    }
  }

  async getCurrentUser(): Promise<SyncHiveUser | null> {
    return toUser(this.readSession());
  }

  /** Sends the access token only when signed in; the server decides what a signed-out request may do. */
  async authorize(headers: Headers): Promise<void> {
    headers.set("x-PublishableKey", this.publishableKey);
    const session = await this.getFreshSession();
    // Leave Authorization out entirely when signed out.
    if (!session) return;
    if (secondsUntilExpiry(session) <= 0) throw notAuthenticatedError();
    headers.set("Authorization", `Bearer ${session.accessToken}`);
  }

  onUserChange(listener: (user: SyncHiveUser | null) => void): () => void {
    this.listeners.add(listener);
    listener(toUser(this.readSession()));
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** An unexpired registration started in this browser, if any. */
  private readRegistration(): Registration | null {
    const stored = this.storage.getItem(this.registrationStorageKey);
    if (stored === null) return null;
    try {
      const registration = JSON.parse(stored) as Registration;
      if (registration.expiresAt > Date.now()) return registration;
    } catch {
      // An unreadable registration falls back to confirming with the password.
    }
    this.storage.removeItem(this.registrationStorageKey);
    return null;
  }

  private readSession(): Session | null {
    const stored = this.storage.getItem(this.storageKey);
    if (stored === null) return null;
    try {
      const session = JSON.parse(stored) as Session;
      // Sessions stored before anonymous access have no account type.
      return { ...session, accountType: session.accountType ?? "STANDARD" };
    } catch {
      // Treat an unreadable session as signed out so the app can recover by signing in.
      return null;
    }
  }

  private setSession(session: Session | null): Session | null {
    if (session) this.storage.setItem(this.storageKey, JSON.stringify(session));
    else this.storage.removeItem(this.storageKey);
    this.scheduleRefresh(session);
    const user = toUser(session);
    for (const listener of this.listeners) listener(user);
    return session;
  }

  /** Renews in the background shortly before expiry. */
  private scheduleRefresh(session: Session | null): void {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = undefined;
    if (typeof window === "undefined" || !session) return;
    const delaySeconds = secondsUntilExpiry(session) - REFRESH_MARGIN_SECONDS;
    this.refreshTimer = setTimeout(
      () => {
        this.getFreshSession().then(
          (fresh) => this.scheduleRefresh(fresh),
          () => undefined,
        );
      },
      Math.max(0, delaySeconds * 1000),
    );
  }

  private async getAuthenticatedSession(): Promise<Session> {
    const session = await this.getFreshSession();
    if (!session || secondsUntilExpiry(session) <= 0) {
      throw notAuthenticatedError();
    }
    return session;
  }

  private async getFreshSession(): Promise<Session | null> {
    const session = this.readSession();
    if (!session || !needsRefresh(session)) return session;
    return this.refreshSession();
  }

  private refreshSession(): Promise<Session | null> {
    // Refresh tokens are single use: share one refresh per client and lock across tabs.
    this.refreshPromise ??= this.withSessionLock(async () => {
      const session = this.readSession();
      // Another tab may have refreshed while this one waited for the lock.
      if (!session || !needsRefresh(session)) return session;
      const response = await this.authRequest("/refresh", {
        refreshToken: session.refreshToken,
      });
      const tokens =
        response.status === 401
          ? null
          : await this.readAuthResponse<Tokens>(response);
      // A sign-in or sign-out while this refresh was in flight wins over its result.
      const current = this.readSession();
      if (current?.refreshToken !== session.refreshToken) return current;
      return this.setSession(
        tokens && sessionFromTokens(tokens, session.accountType),
      );
    }).finally(() => {
      this.refreshPromise = undefined;
    });
    return this.refreshPromise;
  }

  private withSessionLock<T>(action: () => Promise<T>): Promise<T> {
    const operation = this.sessionOperation.then(async (): Promise<T> => {
      if (typeof navigator !== "undefined" && navigator.locks) {
        return await navigator.locks.request(this.storageKey, action);
      }
      return await action();
    });
    // A failed request must not prevent the next session operation.
    this.sessionOperation = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }

  private authRequest(
    path: string,
    body?: object,
    accessToken?: string,
  ): Promise<Response> {
    const headers = new Headers({ Accept: "application/json" });
    if (PUBLISHABLE_KEY_PATHS.has(path)) {
      headers.set("x-PublishableKey", this.publishableKey);
    }
    if (body) headers.set("Content-Type", "application/json");
    if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
    return this.fetchFn(`${this.authBaseUrl}${path}`, {
      method: "POST",
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  private async readAuthResponse<T>(response: Response): Promise<T> {
    if (!response.ok) {
      const text = await response.text();
      let problem: AuthProblem = {};
      try {
        problem = JSON.parse(text);
      } catch {
        // Non-JSON error responses have no problem details.
      }
      const error: SyncHiveAuthError = Object.assign(
        new Error(
          problem.detail ||
            problem.title ||
            `Authentication failed (${response.status}).`,
        ),
        { status: response.status, code: problem.code },
      );
      throw error;
    }
    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  }
}

const secondsUntilExpiry = (session: Session): number =>
  (session.expiresAt - Date.now()) / 1000;

const needsRefresh = (session: Session): boolean =>
  secondsUntilExpiry(session) <= REFRESH_MARGIN_SECONDS;

const sessionFromTokens = (
  tokens: Tokens,
  accountType: SyncHiveAccountType,
): Session => ({
  accessToken: tokens.accessToken,
  refreshToken: tokens.refreshToken,
  expiresAt: Date.now() + tokens.expiresIn * 1000,
  claims: decodeJwtClaims(tokens.accessToken),
  accountType,
});

const notAuthenticatedError = (): SyncHiveAuthError =>
  Object.assign(
    new Error("User is not authenticated. Call signInWithPassword() first."),
    { status: 401, code: "not_authenticated" },
  );

const toUser = (session: Session | null): SyncHiveUser | null => {
  if (!session) return null;
  const { claims } = session;
  return {
    id: typeof claims.sub === "string" ? claims.sub : "",
    email: typeof claims.email === "string" ? claims.email : undefined,
    name: typeof claims.name === "string" ? claims.name : undefined,
    accountType: session.accountType,
    claims,
    accessToken: session.accessToken,
    expiresAt: session.expiresAt,
    get expired() {
      return secondsUntilExpiry(session) <= 0;
    },
  };
};

const decodeJwtClaims = (token: string): Record<string, unknown> => {
  try {
    const bytes = Uint8Array.from(
      atob(normalizeBase64(token.split(".")[1] ?? "")),
      (char) => char.charCodeAt(0),
    );
    return JSON.parse(new TextDecoder().decode(bytes)) as Record<
      string,
      unknown
    >;
  } catch {
    return {};
  }
};
