# Free-access deployment mismatch

The workspace has NEXT_PUBLIC_PAYMENT_GATE_ENABLED=false, but the deployed branch did not include the payment-gate helper or the early return in getEntitlements. The live app therefore still read subscriptions and sent a five-project quota to MCP's database write. The flag was also missing from the Vercel production environment; it has now been explicitly saved as false.

This release brings the existing free-access implementation into the production branch. Browser plan data, feature/export gates, pricing and settings, billing routes, legacy render/video gates and MCP share the same build-time switch. False or unset means free access, all product features and unlimited projects. True retains subscription behavior. Production must be rebuilt after a flag change.

Unlimited MCP writes now send NULL for p_project_limit rather than inventing a large numeric quota. PostgreSQL's existing quota comparison permits NULL while preserving token authentication, ownership, request receipts and revision checks. No live database migration is required for free access. The existing active-project migration is retained as source and tested for paid-mode correctness, but has not been applied to production by this release.

MCP get_capabilities exposes access.payment_gate_enabled, access.project_limit (null for unlimited), and feature entitlements so clients can verify the effective deployed behavior.

Validation covers free/paid entitlements and billing initialization, unlimited browser saves, MCP RPC parameters and scope restrictions, and actual database writes beyond the former limit. Operational bounds on request size, geometry and rate remain in place.
