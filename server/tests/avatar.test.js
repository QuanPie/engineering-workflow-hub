import assert from "node:assert/strict";
import test from "node:test";
import { withServer } from "./test-helper.js";

test("avatar API: auth guard, whitelist validation, self-only update, and reset", async (t) => {
  await withServer(t, async ({ request, login, auth }) => {
    const anonPatch = await request("/api/users/me/avatar", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        avatarConfig: {
          mode: "preset",
          characterId: "turtle",
          accessoryId: "hardhat",
          bgToken: "charcoal",
        },
      }),
    });
    assert.equal(anonPatch.status, 401);

    const eng = await login("eng_1");
    const admin = await login("admin");

    // Missing avatarConfig key -> 400
    const missingKey = await request("/api/users/me/avatar", {
      method: "PATCH",
      headers: auth(eng, { "content-type": "application/json" }),
      body: JSON.stringify({}),
    });
    assert.equal(missingKey.status, 400);

    // Invalid whitelist values -> 400
    for (const bad of [
      { mode: "upload", characterId: "turtle", accessoryId: "none", bgToken: "sky" },
      { mode: "preset", characterId: "dragon", accessoryId: "none", bgToken: "sky" },
      { mode: "preset", characterId: "turtle", accessoryId: "crown", bgToken: "sky" },
      { mode: "preset", characterId: "turtle", accessoryId: "none", bgToken: "neon" },
    ]) {
      const badRes = await request("/api/users/me/avatar", {
        method: "PATCH",
        headers: auth(eng, { "content-type": "application/json" }),
        body: JSON.stringify({ avatarConfig: bad }),
      });
      assert.equal(badRes.status, 400, `expected 400 for ${JSON.stringify(bad)}`);
    }

    // Valid update (with spoofed userId: "admin" in body -> must only update eng_1)
    const preset = {
      mode: "preset",
      characterId: "turtle",
      accessoryId: "hardhat",
      bgToken: "charcoal",
    };
    const okRes = await request("/api/users/me/avatar", {
      method: "PATCH",
      headers: auth(eng, { "content-type": "application/json" }),
      body: JSON.stringify({ userId: "admin", avatarConfig: preset }),
    });
    assert.equal(okRes.status, 200, await okRes.clone().text());
    const okBody = await okRes.json();
    assert.equal(okBody.data.user.id, "eng_1");
    assert.deepEqual(okBody.data.user.avatarConfig, preset);

    // Reflected on GET /api/auth/me for eng_1, NOT admin
    const engMe = (await (await request("/api/auth/me", { headers: auth(eng) })).json()).data;
    assert.deepEqual(engMe.avatar_config, preset);
    const adminMe = (await (await request("/api/auth/me", { headers: auth(admin) })).json()).data;
    assert.equal(adminMe.avatar_config, null);

    // Reset to null
    const resetRes = await request("/api/users/me/avatar", {
      method: "PATCH",
      headers: auth(eng, { "content-type": "application/json" }),
      body: JSON.stringify({ avatarConfig: null }),
    });
    assert.equal(resetRes.status, 200);
    const resetBody = await resetRes.json();
    assert.equal(resetBody.data.user.avatarConfig, null);

    const engMeAfter = (await (await request("/api/auth/me", { headers: auth(eng) })).json()).data;
    assert.equal(engMeAfter.avatar_config, null);
  });
});
