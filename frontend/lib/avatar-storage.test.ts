import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  avatarCleanupPaths,
  avatarStoragePathFromUrl,
  legacyAvatarPath,
  randomAvatarPath,
  // @ts-expect-error -- Node ESM needs the explicit .ts extension.
} from "./avatar-storage.ts";

const USER = "11111111-2222-3333-4444-555555555555";
const RANDOM = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const BASE = "https://example.supabase.co/storage/v1/object/public/avatars";

describe("avatar storage paths", () => {
  test("new uploads get an unguessable random name in the owner folder", () => {
    assert.equal(randomAvatarPath(USER, RANDOM), `${USER}/${RANDOM}.jpg`);
    assert.notEqual(randomAvatarPath(USER, RANDOM), legacyAvatarPath(USER));
    assert.throws(() => randomAvatarPath(USER, "avatar"));
  });

  test("parses own bucket URLs and rejects everything else", () => {
    assert.equal(
      avatarStoragePathFromUrl(`${BASE}/${USER}/${RANDOM}.jpg?v=1`, USER),
      `${USER}/${RANDOM}.jpg`,
    );
    assert.equal(
      avatarStoragePathFromUrl(`${BASE}/${USER}/avatar.jpg`, USER),
      `${USER}/avatar.jpg`,
    );
    // Another user's photo, data URLs, external URLs, traversal.
    assert.equal(avatarStoragePathFromUrl(`${BASE}/other/avatar.jpg`, USER), null);
    assert.equal(avatarStoragePathFromUrl("data:image/jpeg;base64,x", USER), null);
    assert.equal(avatarStoragePathFromUrl("https://x.test/a.jpg", USER), null);
    assert.equal(
      avatarStoragePathFromUrl(`${BASE}/${USER}/../other/avatar.jpg`, USER),
      null,
    );
    assert.equal(avatarStoragePathFromUrl(null, USER), null);
  });

  test("cleanup covers current + legacy paths but keeps the new file", () => {
    assert.deepEqual(
      avatarCleanupPaths(
        [`${BASE}/${USER}/old-random.jpg`, "violet"],
        USER,
        `${USER}/${RANDOM}.jpg`,
      ).sort(),
      [`${USER}/avatar.jpg`, `${USER}/old-random.jpg`],
    );
    assert.deepEqual(
      avatarCleanupPaths([`${BASE}/${USER}/${RANDOM}.jpg`], USER, `${USER}/${RANDOM}.jpg`),
      [`${USER}/avatar.jpg`],
    );
  });
});
