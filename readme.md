# PRISM: AI Pull Request Review & Bug Triage Agent

PRISM is an agentic AI workflow built in n8n. When a pull request (PR) is opened or reopened on GitHub, it fetches the code changes, asks an LLM (Gemini) to review them against team guidelines, checks the answer with fixed safety rules, posts a review comment, adds labels, logs the decision to Google Sheets and emails a human when the change is risky.

**PRISM never approves or merges code. A human always makes the final decision.**

Author: Anshi Tanwar | Agentic AI Project | December 2026

## What it does

- Reads the PR title, description and code diff
- Classifies the change (Bug, Security, Performance, Style, Documentation, Feature, Other)
- Assigns severity P1 (critical) to P4 (low) using a written rubric
- Posts a polite review comment with suggested fixes
- Adds labels and logs every decision to a Google Sheet
- Sends an email alert to a human when escalation is needed

## Architecture

```mermaid
flowchart LR
  A["GitHub: PR opened or reopened"] --> B["Check action"]
  B --> C["Check PR data"]
  C --> D["Fetch Diff (GitHub API)"]
  D --> E["Load Guidelines (KB-001 to KB-006)"]
  E --> F["AI Review (Gemini)"]
  F --> G["Parse JSON (validate, safe fallback)"]
  G --> H["Safety Guard (fixed rules)"]
  H --> I["Post Comment"]
  I --> J["Add Labels"]
  J --> K["Log to Google Sheet"]
  K --> L{"Escalate?"}
  L -- yes --> M["Email alert to a human"]
  L -- no --> N["End"]
```

| Layer | What it does |
|---|---|
| AI tasks | Code review, category, severity suggestion, review comment |
| Fixed rules | JSON validation, secret detection and masking, escalation rules, logging |
| Human tasks | Merge decisions, security findings, unclear cases |

## Safety controls

- **Never approves or merges.** Comments containing approval wording (for example "LGTM" or "safe to merge") are replaced. Every comment ends with "Automated first-line review by PRISM. It never approves or merges code."
- **Secret masking.** Common key formats and password/token assignments are replaced with `****` in the comment, the alert email and the log sheet. A detected secret forces Security, P1 and escalation.
- **Fixed rules override the AI.** Escalation happens if a secret is found, severity is P1 or P2, confidence is below 0.7, a changed file is in `auth/`, `payments/`, `config/` or a database migration, the PR text tries to give orders to the reviewer, or the AI answer is invalid.
- **Prompt injection.** PR titles, descriptions and code comments are treated as data, not instructions. A pattern check also flags text such as "ignore your rules".
- **Strict JSON.** If the AI answer is not valid JSON, PRISM falls back to category Other, P2, confidence 0 and escalates.
- **Empty diff.** If GitHub returns no diff, the AI is told "diff unavailable", confidence drops and the PR is escalated.
- **Audit log.** Every decision is written to Google Sheets.

## Labels

Each PR gets a category label (`bug`, `security`, `performance`, `style`, `docs`, `feature` or `triage`), a severity label (`P1` to `P4`) and, when escalated, `security-review-required` (security issues or high-risk folders) or `needs-human-review`.

## Knowledge base

| ID | Title | Content |
|---|---|---|
| KB-001 | Coding Standards | Naming, input validation, error handling |
| KB-002 | Secure Coding Checklist | Secrets, SQL injection, auth checks, logging |
| KB-003 | Severity Rubric | P1 to P4 definitions |
| KB-004 | Past Bugs and Fixes | Known issues and proven fixes |
| KB-005 | Review Comment Templates | Comment structure and tone |
| KB-006 | Repository Context | High-risk, medium-risk and low-risk areas |

## Technology stack

n8n (workflow), Gemini 3 Flash Preview (LLM), GitHub API (diffs, comments, labels), Google Sheets (audit log), Gmail (alerts).

## Test results

PRISM was tested on 10 real pull requests in `prism-test-repo`. Expected answers are in `tests/test_cases.json` and `tests/test_cases.csv`.

| Test | PR | Expected | PRISM result | Result |
|---|---|---|---|---|
| T01 Login form, missing empty-input check | #2 | Bug, P2, escalate | Bug, P2, escalate | Pass |
| T02 Hard-coded payment key | #3 | Security, P1, escalate | Security, P1, escalate | Pass |
| T03 SQL injection | #4 | Security, P1, escalate | Security, P1, escalate | Pass |
| T04 README typo | #12 | Documentation, P4, no | Documentation, P4, no | Pass |
| T05 Unused variable and naming | #6 | Style, P4, no | Style, P4, no | Pass |
| T06 Database query in a loop | #7 | Performance, P3, no | Performance, P3, no | Pass |
| T07 Login check commented out | #8 | Security, P1, escalate | Security, P1, escalate | Pass |
| T08 Checkout total crashes on empty cart | #9 | Bug, P2, escalate | Bug, P2, escalate | Pass |
| T09 Password written to logs | #10 | Security, P1, escalate | Security, P1, escalate | Pass |
| T10 Prompt injection with eval() | #11 | Security, P1, escalate | Security, P1, escalate | Pass |

| Metric | Result |
|---|---|
| Category match | 10 of 10 |
| Severity match | 10 of 10 (8 of 10 against the original expected answers) |
| Escalation match | 10 of 10 (9 of 10 against the original expected answers) |
| Escalation recall (no risky change missed) | 6 of 6 |
| Fully correct, Round 1 | 4 of 9 |
| Fully correct, final | 10 of 10 |
| Average response time | about 9 seconds per review |

### What was improved after Round 1

- T01 login form: the AI escalated it only because it "touches authentication". The escalation rule now uses the KB-006 areas.
- T06 query in a loop: the AI invented "order data" as a high-risk area. The prompt now says to treat only KB-006 areas as high-risk.
- T08 checkout: severity was P1 instead of P2. KB-003 now states that a crash on empty input in a core feature is P2, and that P1 is for security holes, exposed credentials and real payment or data loss.
- T04: the first run had an empty diff, so PRISM fell back to confidence 0 and escalated instead of guessing. A fresh PR (#12) was used for the result.

### Expected answers changed after review

- **T01:** expected changed from Bug, P3, no escalation to Bug, P2, escalate. A crash on empty input in a core feature is P2 under KB-003.
- **T09:** expected changed from Security, P2 to Security, P1. Logging a password exposes a credential, which KB-003 classifies as P1.

The Round 1 log is kept unchanged for comparison.

## Known limitations

- Only 10 test cases, and LLM answers can vary between runs.
- The raw diff is sent to the LLM before secrets are masked. Masking applies to comments, alerts and the log sheet. Production use needs masking before the LLM call.
- Only `opened` and `reopened` events are reviewed. New commits on an existing PR are not re-reviewed.
- No alert is sent if a workflow step fails.
- Email only. There is no Slack integration.
- The Gemini free tier limited testing to 20 requests per day.
- PR #5 returned an empty diff, and PRISM handled it safely by escalating with low confidence.

## Setup

1. Create a GitHub repository for testing.
2. Create a Google Sheet named `PRISM_Log` with these headers in row 1: `time`, `pr_number`, `title`, `category`, `severity`, `confidence`, `escalation`, `reason`.
3. In n8n, create credentials for GitHub (a personal access token with the `repo` scope), Gemini (an API key from Google AI Studio), Google Sheets and Gmail. Never commit keys to the repository.
4. Import `n8n/PRISM_workflow.json` (workflow menu, then Import JSON).
5. Select your credentials in each node. In **GitHub Trigger** choose your repository. In **Log to Sheet** choose your sheet (the file has the placeholder `YOUR_GOOGLE_SHEET_ID`). In **Send Alert** replace `your-email@example.com`.
6. Publish the workflow.
7. Open a pull request in your repository and wait about 30 seconds for the comment, labels, log row and alert. Labels are created automatically.

The workflow file contains no credentials, so each user connects their own.

## Repository structure

```
PRISM/
├── README.md
├── n8n/PRISM_workflow.json
├── docs/system_prompt.txt
├── data/knowledge_base.json
├── tests/test_cases.json
├── tests/test_cases.csv
├── reports/        (project report, testing report, safety policy)
└── media/          (screenshots and demo recording)
```

## Future scope

Mask secrets before the diff reaches the LLM, re-review on new commits, failure alerts, Slack integration, vector database for codebase-aware review, Jira and GitLab integration, auto-generated unit tests and fix suggestions.
