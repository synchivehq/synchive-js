import { afterEach, describe, expect, it, vi } from "vitest";
import { SyncHiveManagementError, type SyncHiveClient } from "../src";
import {
  API,
  authCalls,
  createV2Client,
  memoryStorage,
  tokens,
  v2Key,
  type Call,
} from "./helpers";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const anonymousSignIn = (sub = "anon-1") => () =>
  Response.json(tokens({ sub }), { status: 201 });

const apiCalls = (calls: Call[]) =>
  calls.filter((call) => call.url.startsWith(API));

describe("signInAnonymously()", () => {
  it("creates an anonymous session and notifies listeners", async () => {
    const { client, calls, events } = createV2Client({
      "/sign-in/anonymous": anonymousSignIn(),
    });

    await client.signInAnonymously();

    const [signIn] = authCalls(calls, "/sign-in/anonymous");
    expect(signIn?.method).toBe("POST");
    expect(signIn?.headers.get("x-PublishableKey")).toBe(v2Key());
    expect(signIn?.headers.has("Authorization")).toBe(false);
    const user = await client.getCurrentUser();
    expect(user?.id).toBe("anon-1");
    expect(user?.accountType).toBe("ANONYMOUS");
    expect(events.at(-1)).toMatchObject({
      isAuthenticated: true,
      user: { id: "anon-1", accountType: "ANONYMOUS" },
    });
  });

  it("authorizes data requests with the anonymous access token", async () => {
    const { client, calls } = createV2Client({
      "/sign-in/anonymous": anonymousSignIn(),
    });

    await client.signInAnonymously();
    await client.get("Product", "P1");

    const user = await client.getCurrentUser();
    expect(apiCalls(calls)[0]?.headers.get("Authorization")).toBe(
      `Bearer ${user?.accessToken}`,
    );
  });

  it("creates a new anonymous account on every call", async () => {
    let n = 0;
    const { client, calls } = createV2Client({
      "/sign-in/anonymous": () => anonymousSignIn(`anon-${++n}`)(),
    });

    await client.signInAnonymously();
    await client.signInAnonymously();

    expect(authCalls(calls, "/sign-in/anonymous")).toHaveLength(2);
    expect((await client.getCurrentUser())?.id).toBe("anon-2");
  });

  it("replaces a stored standard session", async () => {
    const { client } = createV2Client({
      "/sign-in/password": () => Response.json(tokens({ sub: "user-1" })),
      "/sign-in/anonymous": anonymousSignIn(),
    });

    await client.signInWithPassword({ email: "a@b.c", password: "pw" });
    await client.signInAnonymously();

    expect(await client.getCurrentUser()).toMatchObject({
      id: "anon-1",
      accountType: "ANONYMOUS",
    });
  });

  it("is replaced by a password sign-in", async () => {
    const { client, calls } = createV2Client({
      "/sign-in/anonymous": anonymousSignIn(),
      "/sign-in/password": () => Response.json(tokens({ sub: "user-1" })),
    });

    await client.signInAnonymously();
    await client.signInWithPassword({ email: "a@b.c", password: "pw" });

    expect(await client.getCurrentUser()).toMatchObject({
      id: "user-1",
      accountType: "STANDARD",
    });
    expect(authCalls(calls, "/logout")).toHaveLength(0);
  });

  it("keeps the anonymous account type across a refresh", async () => {
    vi.useFakeTimers();
    const { client, calls } = createV2Client({
      "/sign-in/anonymous": () =>
        Response.json(tokens({ sub: "anon-1" }, 10), { status: 201 }),
      "/refresh": () => Response.json(tokens({ sub: "anon-1", n: 1 }, 3600)),
    });

    await client.signInAnonymously();
    await client.get("Product", "P1");

    expect(authCalls(calls, "/refresh")).toHaveLength(1);
    expect(await client.getCurrentUser()).toMatchObject({
      claims: { n: 1 },
      accountType: "ANONYMOUS",
    });
  });

  it("surfaces the server's refusal when anonymous access is off", async () => {
    const { client, events } = createV2Client({
      "/sign-in/anonymous": () =>
        Response.json(
          { title: "Anonymous Access Unavailable", detail: "Anonymous access is unavailable for this App Registration." },
          { status: 403 },
        ),
    });

    await expect(client.signInAnonymously()).rejects.toMatchObject({
      status: 403,
      message: "Anonymous access is unavailable for this App Registration.",
    });
    expect(await client.getCurrentUser()).toBeNull();
    expect(events.at(-1)?.isAuthenticated).toBe(false);
  });

  it("deletes an anonymous account without a password", async () => {
    const { client, calls, events } = createV2Client({
      "/sign-in/anonymous": anonymousSignIn(),
      "/account/delete": () => new Response(null, { status: 204 }),
    });

    await client.signInAnonymously();
    await client.deleteAccount();

    expect(authCalls(calls, "/account/delete")[0]?.body).toEqual({});
    expect(await client.getCurrentUser()).toBeNull();
    expect(events.at(-1)?.isAuthenticated).toBe(false);
  });
});

describe("requests without a session", () => {
  const dataCalls: { name: string; run: (client: SyncHiveClient) => Promise<unknown> }[] = [
    { name: "list", run: (client) => client.list("Product") },
    { name: "get", run: (client) => client.get("Product", "P1") },
    { name: "create", run: (client) => client.create("Product", { name: "Mug" }) },
    { name: "update", run: (client) => client.update("Product", "P1", { hiveId: "P1" }) },
    { name: "deleteFile", run: (client) => client.deleteFile("F1") },
    {
      name: "createUploadUrl",
      run: (client) =>
        client.createUploadUrl({ fileName: "a.txt", contentType: "text/plain", fileSize: 1 }),
    },
    { name: "createDownloadUrl", run: (client) => client.createDownloadUrl("F1") },
  ];

  it.each(dataCalls)("$name sends the publishable key without a token", async ({ run }) => {
    const { client, calls } = createV2Client({});

    await run(client);

    const [request] = apiCalls(calls);
    expect(request?.headers.get("x-PublishableKey")).toBe(v2Key());
    expect(request?.headers.has("Authorization")).toBe(false);
  });

  it("surfaces the server's refusal when public access is off", async () => {
    const { client } = createV2Client({
      "/shape/Product/P1": () =>
        Response.json({ title: "Public Access Disabled" }, { status: 403 }),
    });

    await expect(client.get("Product", "P1")).rejects.toThrow(
      "Request failed (403)",
    );
  });

  it.each([
    { name: "getAccount", run: (client: SyncHiveClient) => client.getAccount() },
    { name: "getPermissions", run: (client: SyncHiveClient) => client.getPermissions() },
  ])("$name sends no token and surfaces the server's 401", async ({ run }) => {
    const { client, calls } = createV2Client({
      "/auth/me": () => Response.json({ title: "Unauthorized" }, { status: 401 }),
    });

    await expect(run(client)).rejects.toBeInstanceOf(SyncHiveManagementError);
    await expect(run(client)).rejects.toMatchObject({ status: 401 });
    expect(calls[0]?.headers.has("Authorization")).toBe(false);
  });
});

describe("account type", () => {
  it("reads a session stored by an earlier SDK version as STANDARD", async () => {
    const storage = memoryStorage();
    const { accessToken, refreshToken } = tokens({ sub: "user-1" });
    storage.setItem(
      `synchive.session:${v2Key()}`,
      JSON.stringify({
        accessToken,
        refreshToken,
        expiresAt: Date.now() + 3_600_000,
        claims: { sub: "user-1" },
      }),
    );
    const { client } = createV2Client({}, storage);

    expect((await client.getCurrentUser())?.accountType).toBe("STANDARD");
  });

  it("returns the account type from getAccount()", async () => {
    const account = {
      hiveId: "anon-1",
      accountType: "ANONYMOUS",
      email: null,
      verifiedAt: null,
      status: "ENABLED",
    };
    const { client } = createV2Client({
      "/sign-in/anonymous": anonymousSignIn(),
      "/auth/me": () =>
        Response.json({ appUserManagementPermission: "NONE", roles: [], policies: [], account }),
    });

    await client.signInAnonymously();

    expect(await client.getAccount()).toEqual(account);
  });

  it("serializes App User sort order", async () => {
    const { client, calls } = createV2Client({
      "/sign-in/password": () => Response.json(tokens({ sub: "user-1" })),
    });

    await client.signInWithPassword({ email: "a@b.c", password: "pw" });
    await client.listAppUsers({ filter: "accountType eq 'ANONYMOUS'", orderby: "email desc" });

    expect(calls.at(-1)?.url).toBe(
      `${API}/auth-users?filter=accountType+eq+%27ANONYMOUS%27&orderby=email+desc`,
    );
  });
});
