export function allowedDemoOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin || URL.parse(origin)?.host !== req.headers.get("host"))
    return false;

  const allowed = process.env.REALTIME_ALLOWED_ORIGIN;
  if (!allowed)
    return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  if (origin === allowed) return true;

  // Only trust the exact deployment and branch hosts supplied by Vercel.
  return (
    process.env.VERCEL_ENV === "preview" &&
    [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL].some(
      (host) => host && origin === "https://" + host,
    )
  );
}
