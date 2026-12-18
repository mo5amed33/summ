import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const supabase = url && anonKey ? createClient(url, anonKey) : null;

/**
 * Reject if a request (Supabase query/auth call) does not settle within
 * `ms`, so loading states surface an error instead of hanging forever
 * on a stalled connection. The underlying request is not cancelled;
 * callers guard with their own active/mounted flags.
 */
export function withTimeout<T>(
  promise: PromiseLike<T>,
  ms = 15_000,
  message = "timeout",
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
