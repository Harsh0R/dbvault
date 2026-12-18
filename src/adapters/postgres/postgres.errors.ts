
export function getPostgresConnectionError(
  error: unknown
): string {
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error
      ? String(error.code)
      : undefined;

  switch (code) {
    case "ECONNREFUSED":
      return "PostgreSQL server is not reachable. Check the host and port.";

    case "ENOTFOUND":
      return "Database hostname could not be resolved.";

    case "ETIMEDOUT":
      return "Connection timed out.";

    case "28P01":
      return "PostgreSQL authentication failed. Check username and password.";

    case "3D000":
      return "The specified database does not exist.";

    case "ECONNRESET":
      return "Connection was unexpectedly reset.";

    default:
      return "Unable to connect to PostgreSQL. Check database configuration and server status.";
  }
}
