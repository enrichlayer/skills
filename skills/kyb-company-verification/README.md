# KYB Company Verification

> **Compliance caveat:** Enrich Layer provides **commercial entity and employment corroboration signals** (domain/web presence, verified headcount, founding year, applicant employment). It is **NOT** a government corporate registry, beneficial-ownership filing, sanctions/OFAC list, or PEP/AML screening provider, and must complement — never replace — regulated KYB/AML/KYC checks.

Checks a business applicant from just their signup email: rejects free and disposable addresses at no cost, then confirms the company exists, its website matches the email domain, it has real verified employees, and the applicant actually works there. It returns `AUTO_APPROVE`, `MANUAL_REVIEW`, or `REJECT_OR_HOLD` with clear flags. A drop-in TypeScript version is in [`snippets/kyb-verify.ts`](./snippets/kyb-verify.ts).

> **Mailbox control first:** an email address alone does not prove identity. Only pass `emailOwnershipVerified: true` after an OTP, magic link, or OAuth check; otherwise the best possible decision is `MANUAL_REVIEW` (`email_ownership_unverified`). Name-only person-lookup matches are also capped at `MANUAL_REVIEW` (`applicant_identity_name_only`).

## Example prompts

- "Run a KYB check on jane@acme.example."
- "Verify this marketplace seller signup: ops@globex.example, claims to be Globex, name Sam Lee."
- "Batch-verify these 20 business signups and tell me which need manual review."

## Credit estimate

| Scenario | Credits |
|---|---|
| Invalid, free, or disposable email | 0 |
| Typical corporate check | 8 |
| With name-based fallback lookup | up to 11 |

## Output preview

```
Decision: MANUAL_REVIEW
Company: Globex (globex.example) · verified employees 1
Applicant: not confirmed at company
Flags: low_or_unverified_headcount, applicant_employment_unverified
Credits: 4
```

## Snippet

```bash
ENRICHLAYER_API_KEY=... KYB_EMAIL_VERIFIED=1 node skills/kyb-company-verification/snippets/kyb-verify.ts jane@acme.example
```
