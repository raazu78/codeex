export function allowedDemoOrigin(req: Request) {
  const origin = req.headers.get("origin");
  const allowed = process.env.REALTIME_ALLOWED_ORIGIN;
  return !(
    !origin ||
    (allowed
      ? origin !== allowed
      : !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) ||
    URL.parse(origin)?.host !== req.headers.get("host")
  );
}
