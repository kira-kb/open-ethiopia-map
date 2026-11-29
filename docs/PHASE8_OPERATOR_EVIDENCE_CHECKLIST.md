# Phase 8 operator evidence checklist — documentation only

**Status:** Draft template. No evidence has been collected, reviewed, or accepted.  
**Decision baseline:** Core Phase 8 and Gaz-8 remain **NO-GO**. This checklist does not change either decision.  
**Scope:** Open Ethiopia Map only. Do not modify external consuming applications.

---

## 1. Purpose

This checklist prepares the operator/external evidence needed for WS-3, WS-4, and WS-5 of `docs/PHASE8_REMEDIATION_PLAN.md`. It is a documentation artifact only.

It does **not** authorize or perform:

- credential rotation or provider validation,
- event production into Redis Streams,
- backup, restore, or rollback execution,
- migration apply, deployment, or container restart,
- live database, Redis, provider, or network calls from this repository,
- applied gazetteer import or reconciliation.

Raw evidence belongs in the operator-controlled system. This repository should contain only redacted evidence identifiers, timestamps, status values, and conclusions.

---

## 2. Rules for recording evidence

Every entry must use these rules:

- Use an **evidence ID**, not a secret, token, key, password, database URL, provider URL, or absolute filesystem path.
- Do not paste correlation IDs, tenant IDs, user data, or stable event payloads into repository documents. Redacted event-ID hashes are acceptable.
- State the **environment identifier** explicitly; never infer production from a service URL or local config.
- Record timestamp, command/procedure, pass/fail status, and measured or observed values.
- Keep local/fake, isolated, and production evidence tiers separate.
- If any required field is missing, the item remains **PENDING** and the NO-GO decision stands.

Suggested record shape:

```text
Evidence ID: <opaque-id>
Timestamp: <ISO-8601>
Environment: <isolated|staging|production-shaped|production>
Procedure: <command name or operator procedure reference>
Status: PENDING | PASS | FAIL
Observed result: <redacted values only>
Remaining unverified: <explicit statement>
```

---

## 3. WS-3 — Credential and browser-key remediation

| Field | Required value | Status |
|---|---|---|
| Credential rotation ticket | Opaque operator ticket ID | PENDING |
| Provider/admin credentials rotated | `YES` / `NO` with evidence ID | PENDING |
| Old credentials revoked at provider | `YES` / `NO` with evidence ID | PENDING |
| Replacement secret storage | Outside repository; no value recorded here | PENDING |
| Repository fingerprint check | Pass/fail from existing fingerprint guard | PENDING |
| Restricted public browser key issued | Key ID only; no key value | PENDING |
| Browser key origin restriction | Restriction summary, no secret | PENDING |
| Browser build rejects non-`pk_live_` keys | Pass/fail with test evidence ID | PENDING |
| Operator confirmation | Redacted confirmation reference | PENDING |

Gate: all fields `PASS`. No raw key, token, or credential value may appear in the repository.

---

## 4. WS-4 — Stable-ID delivery event producers

Stream: `delivery:lifecycle:stream`  
Scope: external producer system; no event is published from this repository.

| Field | Required value | Status |
|---|---|---|
| Producer system identifier | Logical service name only | PENDING |
| Event types published | Delivery lifecycle event names | PENDING |
| Stable event IDs | Redacted ID hashes or opaque examples | PENDING |
| Direct-to-stream confirmation | `YES` / `NO` with evidence ID | PENDING |
| Legacy pub/sub synthesis not used in production | `YES` / `NO` with evidence ID | PENDING |
| Replay/duplicate test | Same stable ID does not double-count confidence | PENDING |
| Consumer group / retry / DLQ evidence | Redacted configuration summary | PENDING |
| Sample window | Start/end timestamps, no payloads | PENDING |
| Producer owner confirmation | Redacted confirmation reference | PENDING |

Gate: all fields `PASS`. Exactly-once confidence end to end must not be claimed until the replay/duplicate evidence is reviewed.

---

## 5. WS-5 — Isolated target and recovery rehearsal

| Field | Required value | Status |
|---|---|---|
| Isolated target confirmation | Opaque confirmation ID from operator | PENDING |
| Target is not production | Explicit `YES` with evidence ID | PENDING |
| Backup artifact reference | Opaque artifact ID/checksum only | PENDING |
| Backup checksum verification | Pass/fail with redacted result | PENDING |
| Restore command/procedure | Harness command name or operator procedure | PENDING |
| `pg_restore` result | Pass/fail with evidence ID | PENDING |
| Post-restore verification | `SELECT 1`, row/checksum checks, redacted result | PENDING |
| Rollback rehearsal | Pass/fail for exact image reference | PENDING |
| Deployment image reference | Tag/digest reference, no registry secret | PENDING |
| `restoreVerified` final value | `true` only after real restore succeeds | PENDING |

Gate: all fields `PASS`. Until then, `restoreVerified` remains `false` and recovery remains unverified.

---

## 6. Cross-cutting acceptance rules

A reviewed evidence pack is accepted only when:

- every applicable field has a redacted evidence ID and explicit status;
- no secret, key, token, URL, absolute path, tenant ID, or user payload is exposed;
- environment tiers are not mixed;
- PENDING or FAIL items are listed with their impact on readiness;
- the reviewer states which NO-GO prerequisites are still open.

Accepted evidence does **not** by itself authorize deployment, migration apply, applied import/reconciliation, or a GO decision. Those still require separate explicit approval gates.

---

## 7. Decision rule

Core Phase 8 and Gaz-8 NO-GO decisions remain in force. This checklist is a preparation template, not collected evidence, not authorization, and not proof of production readiness.
