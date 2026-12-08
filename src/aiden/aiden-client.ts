import type { AidenProfilePayload } from "./mapper";

const AIDEN_API_BASE_URL =
  "https://l8qtmnc692.execute-api.us-west-2.amazonaws.com/v1";

export type CreateAidenProfileInput = AidenProfilePayload;
export type UpdateAidenProfileInput = AidenProfilePayload;

export type AidenRemoteProfile = Record<string, unknown> & {
  id?: string;
  title?: string;
};

export interface AidenClient {
  listProfiles(): Promise<AidenRemoteProfile[]>;
  createProfile(input: CreateAidenProfileInput): Promise<{
    remoteProfileId: string;
    title: string;
  }>;
  updateProfile(remoteProfileId: string, input: UpdateAidenProfileInput): Promise<{
    remoteProfileId: string;
    title: string;
  }>;
  healthCheck(): Promise<{ ok: boolean; message?: string }>;
}

export class AidenApiError extends Error {
  readonly status: number;

  constructor(
    message: string,
    status: number,
  ) {
    super(message);
    this.name = "AidenApiError";
    this.status = status;
  }
}

type FetchImpl = typeof fetch;

const defaultFetch: FetchImpl = (input, init) => globalThis.fetch(input, init);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function bodyOf(response: Response): Promise<unknown> {
  const text = await response.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function bodyDescription(value: unknown) {
  return typeof value === "string" ? value.slice(0, 500) : JSON.stringify(value);
}

export class FellowAidenClient implements AidenClient {
  private readonly credentials: { email: string; password: string };
  private readonly fetchImpl: FetchImpl;

  constructor(
    credentials: { email: string; password: string },
    fetchImpl: FetchImpl = defaultFetch,
  ) {
    this.credentials = credentials;
    this.fetchImpl = fetchImpl;
  }

  private async login() {
    const response = await this.fetchImpl(`${AIDEN_API_BASE_URL}/auth/login`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "Fellow/5 CFNetwork/1568.300.101 Darwin/24.2.0",
      },
      body: JSON.stringify(this.credentials),
    });
    const payload = await bodyOf(response);
    if (!response.ok || !isRecord(payload) || typeof payload.accessToken !== "string") {
      throw new AidenApiError(`Fellow login failed: ${bodyDescription(payload)}`, response.status);
    }
    return payload.accessToken;
  }

  private async request<T>(token: string, path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    headers.set("authorization", `Bearer ${token}`);
    headers.set("user-agent", "Fellow/5 CFNetwork/1568.300.101 Darwin/24.2.0");
    if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");

    const response = await this.fetchImpl(`${AIDEN_API_BASE_URL}${path}`, { ...init, headers });
    const payload = await bodyOf(response);
    if (!response.ok) {
      throw new AidenApiError(
        `Fellow API request failed (${response.status}): ${bodyDescription(payload)}`,
        response.status,
      );
    }
    return payload as T;
  }

  private async deviceId(token: string) {
    const devices = await this.request<unknown>(token, "/devices?dataType=real");
    if (!Array.isArray(devices) || !isRecord(devices[0]) || typeof devices[0].id !== "string") {
      throw new AidenApiError("No Fellow Aiden brewer found", 404);
    }
    return devices[0].id;
  }

  async listProfiles(): Promise<AidenRemoteProfile[]> {
    const token = await this.login();
    const deviceId = await this.deviceId(token);
    const profiles = await this.request<unknown>(token, `/devices/${deviceId}/profiles`);
    if (!Array.isArray(profiles)) throw new AidenApiError("Invalid profiles response", 502);
    return profiles.filter(isRecord) as AidenRemoteProfile[];
  }

  async createProfile(input: CreateAidenProfileInput) {
    const token = await this.login();
    const deviceId = await this.deviceId(token);
    const created = await this.request<unknown>(
      token,
      `/devices/${deviceId}/profiles`,
      { method: "POST", body: JSON.stringify(input) },
    );
    if (!isRecord(created) || typeof created.id !== "string") {
      throw new AidenApiError("Fellow API returned an invalid profile", 502);
    }
    return { remoteProfileId: created.id, title: typeof created.title === "string" ? created.title : input.title };
  }

  async updateProfile(remoteProfileId: string, input: UpdateAidenProfileInput) {
    const token = await this.login();
    const deviceId = await this.deviceId(token);
    await this.request<unknown>(
      token,
      `/devices/${deviceId}/profiles/${encodeURIComponent(remoteProfileId)}`,
      { method: "PATCH", body: JSON.stringify(input) },
    );
    return { remoteProfileId, title: input.title };
  }

  async healthCheck() {
    try {
      await this.login();
      return { ok: true };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  }
}

export class FakeAidenClient implements AidenClient {
  readonly created: CreateAidenProfileInput[] = [];
  private readonly profiles: AidenRemoteProfile[];
  private readonly failure?: Error;

  constructor(
    profiles: AidenRemoteProfile[] = [],
    failure?: Error,
  ) {
    this.profiles = profiles;
    this.failure = failure;
  }

  async listProfiles() {
    if (this.failure) throw this.failure;
    return this.profiles;
  }

  async createProfile(input: CreateAidenProfileInput) {
    if (this.failure) throw this.failure;
    this.created.push(input);
    const remoteProfileId = `fake-${this.created.length}`;
    this.profiles.push({ ...input, id: remoteProfileId });
    return { remoteProfileId, title: input.title };
  }

  async updateProfile(remoteProfileId: string, input: UpdateAidenProfileInput) {
    if (this.failure) throw this.failure;
    const profile = this.profiles.find((candidate) => candidate.id === remoteProfileId);
    if (!profile) throw new AidenApiError(`Fake profile ${remoteProfileId} not found`, 404);
    Object.assign(profile, input);
    return { remoteProfileId, title: input.title };
  }

  async healthCheck() {
    return { ok: !this.failure, message: this.failure?.message };
  }
}
