# Brief contract

How a brief is stored and what the client can do with it.

## Model output

Generation asks the model for JSON matching `BriefOutputSchema`
(`src/server/validators/brief-output.ts`):

```json
{
  "summary": [{ "text": "…", "confidence": "HIGH", "evidence": [{ "sourceAssetId": "…", "excerpt": "…" }] }],
  "goals": [ … ],
  "ambiguities": [{ "text": "…", "reason": "…", "evidence": [] }],
  "followUpQuestions": [ … ]
}
```

A finalized spec uses `FinalizedDocumentOutputSchema` instead, with project
overview, goals, main features, functional and non-functional requirements and
user flows.

## Snapshot

Each brief version is a `BriefSnapshot`.

- `projectId`, `sessionId`, `version`
- `documentType`: `GENERATED_BRIEF | FINALIZED_DOCUMENT`
- `status`: `DRAFT | SHARED | CONFIRMED | SUPERSEDED`
- `sourceBundleVersion`

## Claims

Summary and goal lines are stored as `BriefClaim`, with `section`, `orderIndex`,
`text` and `confidence`. Claims carry evidence and can receive client comments.

## Questions

Ambiguities and follow-up questions are stored as `BriefQuestion`, with
`section`, `orderIndex`, `text`, `reason` and `status`
(`OPEN | ANSWERED | RESOLVED`). Questions can receive comments and answers.

## Evidence

An `EvidenceRef` links a snapshot, a source asset and a source chunk to one claim
or one question, with a `label`, `locator`, `excerpt` and optional `previewUrl`.
This is what the source tags in the editor open.

## Client review

Access goes through a `ShareLink`. The client can submit `BriefComment`s and
`FollowUpAnswer`s, and confirm the snapshot.

- The link must exist and be `ACTIVE`. Expired links count as not found.
- Comments and answers need a `SHARED` snapshot.
- Confirming an already confirmed snapshot is a no-op.

Each comment and answer has a `reviewStatus` (`PENDING | ACCEPTED | DECLINED`)
that the team sets in the workspace before regenerating from feedback.
