// Bound the whole check, including SDK retries and waits outside fetch.
export async function authorizationDeadline<T>(check: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([check, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Authorization check timed out')), 8000);
    })]);
  } finally {
    clearTimeout(timer);
  }
}
