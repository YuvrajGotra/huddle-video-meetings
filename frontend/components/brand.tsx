import Link from "next/link";

export function Brand() {
  return (
    <Link className="brand" href="/" aria-label="Huddle home">
      <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
      <span>huddle<span className="brand-period">.</span></span>
    </Link>
  );
}
