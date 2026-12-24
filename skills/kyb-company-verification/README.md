# KYB Company Verification

> **Compliance caveat:** Enrich Layer provides **commercial entity and employment corroboration signals** (domain/web presence, listed headcount, founding year, applicant employment). It is **NOT** a government corporate registry, beneficial-ownership filing, sanctions/OFAC list, or PEP/AML screening provider, and must complement — never replace — regulated KYB/AML/KYC checks.

Checks a business applicant from just their signup email: rejects free and disposable addresses, confirms the company behind the domain exists, its website matches the email domain, it has employees listed, and the applicant currently works there. It returns `AUTO_APPROVE`, `MANUAL_REVIEW`, or `REJECT_OR_HOLD` with clear flags. A drop-in TypeScript version is in [`snippets/kyb-verify.ts`](./snippets/kyb-verify.ts).

> **Mailbox control first:** an email address alone does not prove identity. Only pass `emailOwnershipVerified: true` after an OTP, magic link, or OAuth check; otherwise the best possible decision is `MANUAL_REVIEW` (`email_ownership_unverified`). Matches found by name (`applicant_identity_name_only`) or from an applicant-supplied profile URL (`applicant_identity_self_reported`) are also capped at `MANUAL_REVIEW`.

**On v3:** email triage, company match, website check, headcount and employment from the signup email all work. The name fallback follows a work email that `enrichlayer_work_contact_find` marks `valid`, then a people search by name and company; both are capped at manual review. The applicant's own profile URL also works.

## Example prompts

- "Run a KYB check on jane@acme.example."
- "Verify this marketplace seller signup: ops@globex.example, claims to be Globex, name Sam Lee."
- "Batch-verify these 20 business signups and tell me which need manual review."

## Credit estimate

| Scenario | Credits (stored copies) |
|---|---|
| Invalid, free, or disposable email caught locally | 0 |
| Rejected by `enrichlayer_contact_validate`, or no company at the domain | 1 |
| Typical corporate check | 3 |
| With name or profile-URL fallback | up to 4 |

Each profile that has to be fetched live adds 9 credits (worst case 21 for a typical check). A batch of 20 corporate signups is about 60 credits; the skill quotes that and waits for confirmation. Errors and 404s are free, and the run reports the actual total.

## Output preview

```
Decision: MANUAL_REVIEW
Company: Globex (globex.example) · employees listed 1
Applicant: not confirmed at company
Flags: low_or_unverified_headcount, applicant_employment_unverified
Credits: 3
```

## Snippet

```bash
ENRICHLAYER_API_KEY=... KYB_EMAIL_VERIFIED=1 node skills/kyb-company-verification/snippets/kyb-verify.ts jane@acme.example
```
