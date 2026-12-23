import type { IndexerReporter } from "@plimsoll/sdk";
import { isAuditedReporter } from "@/lib/reporters";

export const REPORTER_VERIFICATION_DESCRIPTION =
  "Registered in the Plimsoll reporter registry with the Auditor role. This reporter can sign Auditor-signed reserve reports.";

export function ReporterVerificationBadge({
  role,
  label = "Verified auditor",
}: {
  role: IndexerReporter["role"] | null | undefined;
  label?: string;
}) {
  if (!isAuditedReporter(role)) return null;
  return (
    <span className="pill reporter-verified-badge" title={REPORTER_VERIFICATION_DESCRIPTION}>
      <svg width={12} height={12} viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M8 1.5L13 3.5V7.5C13 10.6 10.9 13 8 14.5C5.1 13 3 10.6 3 7.5V3.5L8 1.5Z"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="M5.5 8L7.2 9.7L10.5 6.2"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {label}
    </span>
  );
}

export default ReporterVerificationBadge;
