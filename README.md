# SyncHive JS SDK

JavaScript SDK for authenticating and communicating securely with SyncHive.

## Install

```bash
npm install @synchive/synchive-js
```

## Usage

```ts
import { SyncHiveClient } from "@synchive/synchive-js";

const synchive = new SyncHiveClient({
  publishableKey: "sh_publishable_v2_us-west-2_cHJvZDo6...",
});

// Call once after creating the client, before rendering UI that depends on auth state.
// Restores any saved session, refreshing tokens when needed.
// In the browser, also schedules background token refresh.
await synchive.init();

// Sign up: email the user a link to verificationPageUrl carrying a verification token.
try {
  await synchive.signUpWithPassword({
    email,
    password,
    // Must be one of your app's allowed App URLs in SyncHive
    verificationPageUrl: `${location.origin}/verify-email`,
  });
  // Tell the user to check their email
} catch (error) {
  // Surface sign-up errors to the user
  console.error("Sign-up failed:", error);
}

// Sign up: on the verification page (configured above), read the "sh_verification_token" token from URL params and complete the registration.
const verificationToken = new URLSearchParams(location.search).get(
  "sh_verification_token",
);
if (verificationToken) {
  try {
    await synchive.completeRegistration({ token: verificationToken });
    // The user is now signed in
  } catch (error) {
    // On registration_password_required, ask for the password they signed up with and try again.
    // Surface other errors, e.g. a superseded link, to the user
    console.error("Email confirmation failed:", error);
  }
} else {
  // Tell the user the link is missing or broken, and offer to send a new one
}

// Sign up: send a new verification email.
try {
  await synchive.resendVerification({
    email,
    // Must be one of your app's allowed App URLs in SyncHive
    verificationPageUrl: `${location.origin}/verify-email`,
  });
} catch (error) {
  console.error("Resending verification failed:", error);
}

// Sign in with email and password.
try {
  await synchive.signInWithPassword({ email, password });
} catch (error) {
  // Surface sign-in errors to the user
  console.error("Sign-in failed:", error);
}

// Sign in anonymously
try {
  await synchive.signInAnonymously();
} catch (error) {
  // Surface anonymous sign-in errors to the user
  console.error("Anonymous sign-in failed:", error);
}

// Forgot password: email the user a link to passwordResetPageUrl carrying a single-use reset token.
try {
  await synchive.requestPasswordReset({
    email,
    // Must be one of your app's allowed App URLs in SyncHive
    passwordResetPageUrl: `${location.origin}/reset-password`,
  });
  // Tell the user to check their email
} catch (error) {
  console.error("Password reset request failed:", error);
}

// Forgot password: on the password reset page (configured above), read the "sh_password_reset_token" token from URL params and complete the password reset.
const resetToken = new URLSearchParams(location.search).get(
  "sh_password_reset_token",
);
if (resetToken) {
  try {
    await synchive.completePasswordReset({ token: resetToken, newPassword });
    // Ask the user to sign in with their new password
  } catch (error) {
    // Surface reset errors, e.g. an expired link, to the user
    console.error("Password reset failed:", error);
  }
} else {
  // Tell the user the link is missing or broken, and offer to send a new one
}

// Change the signed-in user's password.
try {
  await synchive.changePassword({ currentPassword, newPassword });
} catch (error) {
  console.error("Password change failed:", error);
}

// Listen for auth lifecycle events.
synchive.onAuthStateChange(({ user }, event) => {
  // Events fire immediately on mount, then again whenever auth state changes.
  if (event === "authenticated") {
    // Set user state and show logged-in UI.
    // setUser(user);
  }

  if (event === "unauthenticated") {
    // Clear user state and show logged-out UI.
    // setUser(null);
  }
});

// User permissions and management
try {
  const permissions = await synchive.getPermissions();
  const users = await synchive.listAppUsers({ top: 20 });
  // Assigning Roles requires EDIT permission.
  await synchive.assignAppUserRole(accountHiveId, roleId);
} catch (error) {
  console.error("User management failed:", error);
}

// Data helpers
try {
  const products = await synchive.list("Product", {
    top: 20,
    skip: 0,
    filter: "name eq 'Two-Slice Toaster'",
    orderby: "createdOn desc,name asc",
  });
  const product = await synchive.get("Product", "D6BFA0AB71A1");
  const created = await synchive.create("Product", {
    name: "Two-Slice Toaster",
    sku: "TOASTER-2S-BLK",
  });
  // Updates require a root hiveId matching the ID passed to update().
  // The payload can be either a partial shape or a full shape.
  const updated = await synchive.update("Product", "D6BFA0AB71A1", {
    hiveId: "D6BFA0AB71A1",
    status: "discontinued",
  });
} catch (error) {
  // Surface data errors to the user
  console.error("Data load failed:", error);
}

// File helpers
try {
  const uploaded = await synchive.uploadFile(file);
  const downloaded = await synchive.downloadFile(uploaded.fileHiveId);
  // Downloaded blob to save, preview, etc
  await synchive.deleteFile(uploaded.fileHiveId);
} catch (error) {
  // Surface file errors to the user
  console.error("File operation failed:", error);
}
```

## Helpers

### Setup and session

- `init(): Promise<void>`
- `onAuthStateChange(listener: AuthStateChangeListener): AuthStateChangeUnsubscribe` (returns a cleanup callback)
- `getCurrentUser(): Promise<SyncHiveUser | null>`
- `signOut(): Promise<void>`

### Sign-up and sign-in

- `signUpWithPassword(signUp: { email: string; password: string; verificationPageUrl: string }): Promise<void>`
- `completeRegistration(completion: { token: string; password?: string }): Promise<void>`
- `resendVerification(resend: { email: string; verificationPageUrl: string }): Promise<void>`
- `signInWithPassword(credentials: { email: string; password: string }): Promise<void>`
- `signInAnonymously(): Promise<void>`

### Passwords

- `changePassword(change: { currentPassword: string; newPassword: string }): Promise<void>`
- `requestPasswordReset(request: { email: string; passwordResetPageUrl: string }): Promise<void>`
- `completePasswordReset(completion: { token: string; newPassword: string }): Promise<void>`

### Account (signed-in user)

- `getAccount(): Promise<SyncHiveAccount>`
- `getPermissions(): Promise<SyncHivePermissions>`
- `requestEmailChange(request: { currentPassword: string; newEmail: string; verificationPageUrl: string }): Promise<EmailChangeRequestResult>`
- `confirmEmailChange(completion: { token: string }): Promise<EmailChangeConfirmationResult>`
- `deleteAccount(request?: { currentPassword?: string }): Promise<void>`

### Data

- `list<T>(shape: string, params?: { top?: number; skip?: number; filter?: string; orderby?: string }): Promise<{ shapes: T[]; pagination: { totalItems?: number; totalPages?: number; pageNumber?: number; pageSize?: number } }>`
- `get<T>(shape: string, hiveId: string): Promise<T>`
- `create<T>(shape: string, payload: T): Promise<T>`
- `update<T>(shape: string, hiveId: string, payload: Partial<T> | T): Promise<T | null>`

### Files

- `uploadFile(file: File, options?: { fileHiveId?: string }): Promise<{ fileHiveId: string; uploadUrl: string; uploadToken: string; expiresOn: string }>`
- `downloadFile(fileHiveId: string): Promise<{ fileHiveId: string; fileName: string; fileSize: number; contentType?: string; blob: Blob }>`
- `deleteFile(fileHiveId: string): Promise<void>`

#### Lower-level helpers

- `createUploadUrl(payload: { fileName: string; contentType: string; fileSize: number; fileHiveId?: string }): Promise<{ fileHiveId: string; uploadUrl: string; uploadToken: string; expiresOn: string }>`
- `createDownloadUrl(fileHiveId: string): Promise<{ fileHiveId: string; fileName: string; fileSize: number; contentType?: string; downloadUrl: string; expiresOn: string }>`

### User management

With SyncHive Roles enabled, viewing users and assignments requires `VIEW` or `EDIT` permission. Making changes requires `EDIT` permission.

- `createAppUser(input: AppUserCreate): Promise<AppUser>`
- `inviteAppUser(accountHiveId: string, invitation: AppUserInvitation): Promise<AppUser>`
- `listAppUsers(params?: AppUserListParams): Promise<AppUserCollection>`
- `getAppUser(accountHiveId: string): Promise<AppUser>`
- `updateAppUser(accountHiveId: string, update: { status: "ENABLED" | "DISABLED" }): Promise<AppUser>`
- `enableAppUser(accountHiveId: string): Promise<AppUser>`
- `disableAppUser(accountHiveId: string): Promise<AppUser>`
- `removeAppUser(accountHiveId: string): Promise<AppUser>`
- `assignAppUserRole(accountHiveId: string, roleId: number): Promise<SyncHiveRoleAssignment>`
- `removeAppUserRole(accountHiveId: string, roleId: number): Promise<void>`
- `listAppRoles(params?: AppRoleListParams): Promise<AppRoleCollection>`
- `listRoleMembers(roleId: number, params?: AppUserListParams): Promise<AppUserCollection>`

## Notes

- Tokens are stored in `localStorage`. Be aware any XSS in your app can expose these tokens.
- `init()` restores the stored session.
- Password sign-in and token refresh automatically include your configured publishable key to identify the app.
- `signUpWithPassword()`, `resendVerification()`, `requestPasswordReset()` and `requestEmailChange()` throw a `SyncHiveAuthError` with `code` `invalid_redirect` if `verificationPageUrl` or `passwordResetPageUrl` isn't one of your app's allowed App URLs in SyncHive.
- `signInWithPassword()` throws a `SyncHiveAuthError` with `code` `account_email_not_verified` if the user hasn't confirmed their email yet.
- `signUpWithPassword()` emails a link to `verificationPageUrl` with `sh_verification_token` added to the query. It doesn't sign the user in. It reuses an invited account or, when self-registration is open, a draft. A `SyncHiveAuthError` can indicate `invitation_required`, `email_already_in_use` or `invalid_password`.
- `completeRegistration()` takes the `sh_verification_token` query parameter from the verification email link, and signs the user in. When the user confirms in the same browser they signed up in, the SDK proves the sign-up for them. Otherwise it throws `registration_password_required`: ask for the password they signed up with and call it again with `password`. A wrong password throws `incorrect_password`, a link replaced by a newer one throws `superseded_verification_link`, and a used, expired or unknown link throws `invalid_confirmation`.
- `resendVerification()` emails a new link and makes the previous one stop working. It can be sent once every 60 seconds (`email_request_rate_limited` otherwise).
- `changePassword()` requires a signed-in user. It throws a `SyncHiveAuthError` with `code` `incorrect_password` if `currentPassword` is wrong, or `invalid_password` if `newPassword` doesn't meet the password policy.
- `requestPasswordReset()` emails a single-use link, valid for 24 hours, to `passwordResetPageUrl` with `sh_password_reset_token` added to the query. The account's email must be verified (`account_email_not_verified` otherwise), and a new email can be requested once every 60 seconds (`email_request_rate_limited` otherwise).
- `completePasswordReset()` takes the `sh_password_reset_token` query parameter from the reset email link. Used, expired or superseded links throw `used_password_reset_link`, `expired_password_reset_link` or `superseded_password_reset_link`. A reset signs the user out everywhere and doesn't sign them in, so send them to sign in afterwards.
- `getAccount()` fetches current account details (`hiveId`, `accountType`, `email`, `verifiedAt`, `status`); `getCurrentUser()` reads local access-token claims.
- `requestEmailChange()` requires a signed-in user and their current password. The original email stays active until confirmation. Links are single-use, expire after 24 hours, and can be requested once every 60 seconds.
- Pass the emailed `sh_email_change_token` to `confirmEmailChange()` while signed in as the same account and App Registration, then remove it from the callback URL. Success signs the user out everywhere; sign in again with the new email.
- `deleteAccount()` requires the current password (anonymous accounts need none) and permanently soft-deletes the signed-in account. Success signs the user out everywhere. The retained identity reports `REMOVED`, has no email or role assignments, and cannot be restored. A Hive Admin can also set `status: "REMOVED"` through the management API to perform the same cleanup without the App User password, including for unverified accounts; this clears email, credentials, role memberships and email-change records and revokes sessions and authentication/recovery links while preserving the identity and app data. A Hive Admin can hard-delete the retained identity through the management DELETE endpoint. These email-change/deletion methods throw `SyncHiveAuthError` on HTTP failures.
- `onAuthStateChange()` calls your listener immediately with current state, then again whenever auth state changes.
- Auth lifecycle event names are exported as SDK types via `AuthStateChangeTrigger`: `"authenticated"` and `"unauthenticated"`.
- On initial mount, the first emitted event can be either `"authenticated"` or `"unauthenticated"` depending on whether a valid session already exists.
- `getPermissions()` returns the signed-in user's `appUserManagementPermission` (`NONE`, `VIEW`, or `EDIT`), plus Roles and Policies as `{ id, name }` objects.
- With SyncHive Roles disabled, `getAccount()` still returns account details and `getPermissions()` returns `EDIT` with empty Roles and Policies. Standard users can manage App Users. Role management requires SyncHive Roles to be enabled. Protected Roles can only be assigned by their members.
- `createAppUser({ email })` creates a draft. `inviteAppUser(id, { registrationPageUrl })` emails the sign-up link. Invitations can be resent after 60 seconds.
- `listAppUsers()` also lists the Hive's shared PUBLIC account (`accountType: "PUBLIC"`), which can't be changed or removed. Filter by `accountType` or `hiveId` with `eq`/`ne`, e.g. `filter: "accountType ne 'PUBLIC'"`, and sort with `orderby`, e.g. `orderby: "accountType asc,email desc"` (by `hiveId`, `email`, `accountType` or `status`; default email, then ID).
- `listAppUsers()` includes removed accounts by default in results and count. Use `listAppUsers({ filter: "status ne 'REMOVED'" })` to exclude them before counting and pagination, or `filter: "status eq 'REMOVED'"` to list only removed accounts. Status comparisons support `eq`/`ne` with `DRAFT`, `INVITED`, `ENABLED`, `DISABLED`, `UNVERIFIED` or `REMOVED` (case-sensitive), and can be combined with `contains(email,'text')` using `and`, `or` and parentheses. `getAppUser()` can also retrieve retained removed identities. `AppUser.status` is `DRAFT`, `INVITED`, `ENABLED`, `UNVERIFIED`, `DISABLED`, or `REMOVED`; removed users have `roles: []`. Use `disableAppUser(id)` or `enableAppUser(id)` to disable or enable a verified account. Disabling revokes its sessions and outstanding authentication links. Delegated SDK updates cannot enable or disable unverified accounts; verification determines when they become enabled. `updateAppUser()` accepts only `ENABLED` or `DISABLED`. Removed accounts cannot be updated or assigned roles, and `listRoleMembers()` always excludes them. `removeAppUser()` retains the record and returns the removed account. Hard deletion of retained removed accounts requires a Hive Admin in Connect.
- HTTP failures from `getAccount()`, `getPermissions()` and user management methods throw the exported `SyncHiveManagementError` class, so callers can use `error instanceof SyncHiveManagementError`. It has `status` and optional `title`, `detail`, and `code` fields. Its message uses the response detail, then title, then body text, then a generic message. When signed out, these methods send the request without an access token, so the server's 401 is thrown as a `SyncHiveManagementError`. Network failures propagate their original errors.
- `update()` returns the updated shape, or `null` after soft deletion. To soft-delete a record, set `isDeleted: true` in the update payload; this requires soft deletion to be enabled on the shape.
- `uploadFile()` / `downloadFile()` are convenience wrappers: they call `createUploadUrl()` / `createDownloadUrl()` for you, then PUT/fetch the file bytes to/from that URL.
- `createUploadUrl()` / `createDownloadUrl()` are for when you need more control over the file transfer than `uploadFile()` / `downloadFile()` give you — e.g. tracking upload progress via `XMLHttpRequest`'s `upload.onprogress`.

## Upgrading from 1.x

- 2.x requires a V2 publishable key (`sh_publishable_v2_...`). V1 keys throw an error.
- `signInRedirect()` and `signOutRedirect()` are replaced by `signInWithPassword()`, `signUpWithPassword()` and `signOut()`.
- `SyncHiveUser` fields are renamed: `profile.sub` is now `id`, `profile.email` is `email`, `profile.name` is `name`, `profile` is `claims`, and `access_token` is `accessToken`. `expires_at` (seconds) is now `expiresAt` (milliseconds).
