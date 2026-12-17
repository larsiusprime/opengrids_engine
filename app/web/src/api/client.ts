import createClient from "openapi-fetch";
import { isFailure, noteFailure } from "../lib/failures";
import { t } from "../wording";
import type { components, paths } from "./schema";

export const api = createClient<paths>({ baseUrl: "" });

export type Project = components["schemas"]["Project"];

/** Unwrap an openapi-fetch result, turning API errors into thrown Errors with the server's message. */
export function unwrap<T>(result: { data?: T; error?: unknown }): T {
  if (result.error !== undefined || result.data === undefined) {
    const error = result.error as { detail?: unknown; failure?: unknown } | undefined;
    if (typeof error?.detail === "string") throw new Error(error.detail);
    // A bug on OAK Shield's side (a 500): logged there with its traceback; its reference here, and in the failure bar.
    if (isFailure(error?.failure)) {
      noteFailure(error.failure);
      throw new Error(t.project.serverErrorRef({ ref: error.failure.ref }));
    }
    throw new Error(t.project.serverError);
  }
  return result.data;
}
