/**
 * Profile-photo storage paths (pure, unit-testable).
 *
 * Photos used to live at the predictable `<user_id>/avatar.jpg` in a
 * public-read bucket, so knowing a user id revealed their photo URL.
 * New uploads use an unguessable random file name inside the same
 * owner folder (storage policies key on the folder, so they keep
 * working); the public URL is then only reachable by whoever was
 * given the link. This is not access control — a private bucket with
 * signed URLs would be — but it stops enumeration.
 */

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Random, non-enumerable object path for a new avatar upload. */
export function randomAvatarPath(userId: string, randomId: string): string {
  if (!UUID_PATTERN.test(randomId)) {
    throw new Error("avatar random id must be a UUID");
  }
  return `${userId}/${randomId.toLowerCase()}.jpg`;
}

/** Legacy predictable path, still removed on replace/delete. */
export function legacyAvatarPath(userId: string): string {
  return `${userId}/avatar.jpg`;
}

/**
 * Storage object path behind a stored avatar URL, or null when the
 * value is not an `avatars` bucket URL owned by this user (data URL,
 * external URL, another user's folder, traversal attempt…). Only
 * paths under the owner's own folder are ever returned, so cleanup
 * can never delete somebody else's photo.
 */
export function avatarStoragePathFromUrl(
  value: string | null | undefined,
  userId: string,
): string | null {
  if (!value || !userId) return null;
  let pathname: string;
  try {
    pathname = new URL(value).pathname;
  } catch {
    return null;
  }
  const marker = "/storage/v1/object/";
  const markerIndex = pathname.indexOf(marker);
  if (markerIndex < 0) return null;
  // …/object/public/avatars/<path> | …/object/sign/avatars/<path> |
  // …/object/authenticated/avatars/<path>
  const rest = pathname.slice(markerIndex + marker.length);
  const match = /^(?:public|sign|authenticated)\/avatars\/(.+)$/.exec(rest);
  if (!match) return null;
  let path: string;
  try {
    path = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  if (
    !path.startsWith(`${userId}/`) ||
    path.includes("..") ||
    path.includes("\\") ||
    path.endsWith("/")
  ) {
    return null;
  }
  return path;
}

/**
 * Every stored-object path that should be cleaned up for this profile:
 * the paths behind the current avatar_url/avatar_style values plus the
 * legacy predictable path, de-duplicated, minus `keepPath` (the file
 * just uploaded and saved).
 */
export function avatarCleanupPaths(
  values: Array<string | null | undefined>,
  userId: string,
  keepPath?: string | null,
): string[] {
  const paths = new Set<string>();
  for (const value of values) {
    const path = avatarStoragePathFromUrl(value, userId);
    if (path) paths.add(path);
  }
  paths.add(legacyAvatarPath(userId));
  if (keepPath) paths.delete(keepPath);
  return [...paths];
}
