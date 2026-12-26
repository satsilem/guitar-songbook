import { unstable_rethrow } from "next/navigation";

export const NOT_SAVED = "Not saved. Check the connection and try again.";

/** The answer of a server action, or `instead` when it did not get through. Without this, React shows an error page and what was typed is gone. */
export async function orElse<T>(answer: Promise<T>, instead: T): Promise<T> {
  try {
    return await answer;
  } catch (error) {
    unstable_rethrow(error); // a redirect
    return instead;
  }
}
