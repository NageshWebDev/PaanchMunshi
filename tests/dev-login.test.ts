import assert from "node:assert/strict";
import test from "node:test";
import { devCredentialsMatch, isDevLoginEnabled } from "../src/lib/dev-login";

const EMAIL = "dev@paanchmunshi.local";
const SECRET = "unit-test-secret";

function withEnv(values: Record<string, string | undefined>, run: () => void) {
  const previous = new Map<string, string | undefined>();
  for (const [key, value] of Object.entries(values)) {
    previous.set(key, process.env[key]);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    run();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("dev login stays off unless the flag is exactly true", () => {
  withEnv({ ENABLE_DEV_LOGIN: undefined, DEV_LOGIN_EMAIL: EMAIL, DEV_LOGIN_SECRET: SECRET }, () => {
    assert.equal(isDevLoginEnabled(), false);
    assert.equal(devCredentialsMatch(EMAIL, SECRET), false);
  });
  withEnv({ ENABLE_DEV_LOGIN: "false", DEV_LOGIN_EMAIL: EMAIL, DEV_LOGIN_SECRET: SECRET }, () => {
    assert.equal(devCredentialsMatch(EMAIL, SECRET), false);
  });
});

test("dev login accepts only the configured email and secret", () => {
  withEnv({ ENABLE_DEV_LOGIN: "true", DEV_LOGIN_EMAIL: EMAIL, DEV_LOGIN_SECRET: SECRET }, () => {
    assert.equal(devCredentialsMatch(`  ${EMAIL.toUpperCase()}  `, SECRET), true);
    assert.equal(devCredentialsMatch(EMAIL, "nope"), false);
    assert.equal(devCredentialsMatch("other@example.com", SECRET), false);
    assert.equal(devCredentialsMatch(EMAIL, ""), false);
  });
  withEnv({ ENABLE_DEV_LOGIN: "true", DEV_LOGIN_EMAIL: EMAIL, DEV_LOGIN_SECRET: "" }, () => {
    assert.equal(devCredentialsMatch(EMAIL, ""), false);
  });
});
