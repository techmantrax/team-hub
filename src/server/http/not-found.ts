import { notFound } from "next/navigation";
import { AppError } from "@/server/http/errors";

/** For pages: a service's 404 becomes the Next.js not-found page; other errors pass through. */
export async function loadOr404<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  }
}
