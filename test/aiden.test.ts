import assert from "node:assert/strict";
import { test } from "node:test";
import { FellowAidenClient } from "../src/aiden/aiden-client.ts";

const payload = {
  profileType: 0 as const,
  title: "CB-12345678-Ethiopia-Guji",
  ratio: 16,
  bloomEnabled: true,
  bloomRatio: 2,
  bloomDuration: 35,
  bloomTemperature: 96,
  ssPulsesEnabled: true,
  ssPulsesNumber: 3,
  ssPulsesInterval: 30,
  ssPulseTemperatures: [96, 96, 96],
  batchPulsesEnabled: true,
  batchPulsesNumber: 2,
  batchPulsesInterval: 30,
  batchPulseTemperatures: [96, 96],
};

test("creates a profile through the Fellow HTTPS API", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith("/auth/login")) {
      return new Response(JSON.stringify({ accessToken: "test-token" }), { status: 200 });
    }
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("authorization"), "Bearer test-token");
    if (url.includes("/devices?")) {
      return new Response(JSON.stringify([{ id: "device-1" }]), { status: 200 });
    }
    assert.equal(init?.method, "POST");
    assert.deepEqual(JSON.parse(String(init?.body)), payload);
    return new Response(JSON.stringify({ id: "p1", title: payload.title }), { status: 201 });
  };

  const result = await new FellowAidenClient(
    { email: "user@example.com", password: "secret" },
    fetchImpl,
  ).createProfile(payload);

  assert.deepEqual(result, { remoteProfileId: "p1", title: payload.title });
  assert.equal(calls.length, 3);
});

test("updates a profile through the Fellow PATCH endpoint", async () => {
  const updated = { ...payload, title: "CB-87654321-Ethiopia-Guji", ratio: 17 };
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith("/auth/login")) {
      return new Response(JSON.stringify({ accessToken: "test-token" }), { status: 200 });
    }
    if (url.includes("/devices?")) return new Response(JSON.stringify([{ id: "device-1" }]), { status: 200 });
    assert.equal(url, "https://l8qtmnc692.execute-api.us-west-2.amazonaws.com/v1/devices/device-1/profiles/p1");
    assert.equal(init?.method, "PATCH");
    assert.deepEqual(JSON.parse(String(init?.body)), updated);
    return new Response(null, { status: 204 });
  };

  const result = await new FellowAidenClient(
    { email: "user@example.com", password: "secret" },
    fetchImpl,
  ).updateProfile("p1", updated);

  assert.deepEqual(result, { remoteProfileId: "p1", title: updated.title });
});

test("default Worker fetch preserves its global context", async () => {
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith("/auth/login")) return new Response(JSON.stringify({ accessToken: "test-token" }), { status: 200 });
    if (url.includes("/devices?")) return new Response(JSON.stringify([{ id: "device-1" }]), { status: 200 });
    return new Response(JSON.stringify([]), { status: 200 });
  };

  try {
    const result = await new FellowAidenClient({ email: "user@example.com", password: "secret" }).listProfiles();
    assert.deepEqual(result, []);
    assert.equal(calls.length, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
