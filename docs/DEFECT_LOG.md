# Defect Log

EWMP Portal, Group 4. Owner: Jessica Cheyzia (Quality Assurance).

**Severity.** High: can produce wrong credits, block the workflow or create a security risk. Medium: lets invalid data in without affecting credits. Low: affects convenience only.

**Process.** Every defect is given an ID, reproduced first by an automated test that fails, fixed, and closed only when that test and the full suite pass. Defects D01 to D05 were found in a trial session in which another group tested the deployed portal while the client observed; D06 and D07 were found by the team. Defects D01 to D07 were found between 24 and 30 November 2026 and were fixed and retested by 30 November 2026. D08 and D09 were found while deploying the PostgreSQL version and were fixed in version 1.1.0.

| ID | Defect | Severity | Found by, date | Fix | Retest (test cases) | Status |
|---|---|---|---|---|---|---|
| D01 | Lecturer cannot edit a form after submitting it; a reviewer cannot return a form after approving it | High | Trial by another group, observed by the client, 24 to 30 Nov | Added withdraw (lecturer, until the Head acts) and take back (Head, until the Admin acts); Admin may return a head approved form | TC16 to TC21, TC36 | Closed |
| D02 | Number fields accept negative and unlimited values | High | Trial by another group, observed by the client, 24 to 30 Nov | Shared FIELD_LIMITS checked in the browser and on the server; number inputs block the minus sign and exponents; Admin values limited too | TC07 to TC10, TC14, TC34, TC35 | Closed |
| D03 | Show password works only once (the browser's own button disappears after the field loses focus) | Low | Trial by another group, observed by the client, 24 to 30 Nov | Own show and hide button on every password field; browser button hidden; confirmation field added | TC33, TC40 | Closed |
| D04 | Feedback can be saved with a blank academic year | Medium | Trial by another group, observed by the client, 24 to 30 Nov | Semester and academic year are required lists; server checks the format and that some text is given | TC28, TC29, TC39 | Closed |
| D05 | After final approval the Admin cannot return a form whose credits are incomplete | High | Trial by another group, observed by the client, 24 to 30 Nov | Added "Reopen for revision" for the Admin with a required reason; form must pass both approvals again | TC24, TC25, TC37, TC38 | Closed |
| D06 | Editing a user with a too short password still saved the other changes (partial save) | Medium | Team, 24 to 30 Nov, while writing the regression tests | Password is checked before anything is saved | TC30 | Closed |
| D07 | Evidence links accept script links (javascript:), a cross site scripting risk | High | Team, 24 to 30 Nov, security review | Only http and https links accepted, in the browser and on the server; links rendered safely | TC13 | Closed |
| D08 | A lecturer's yearly overview page (/lecturers/:id) is blank for the Head of Faculty and the Admin after the move to PostgreSQL | High | Team, during deployment testing, 30 Nov | The yearly data is awaited before the reply is sent (review.js) | TC42 | Closed |
| D09 | Pages keep showing an old status (for example "With Head of Faculty" after the form was returned) until the user reloads | Medium | Team, during deployment testing, 30 Nov | Pages refresh quietly when a notification arrives and when the tab is reopened; the bell checks every 15 seconds | TC41 (no errors), manual check in Google Chrome | Closed |

Test case IDs refer to [TESTING.md](TESTING.md).

## Template for new defects

| ID | Defect | Severity | Found by, date | Steps to reproduce | Fix | Retest | Status |
|---|---|---|---|---|---|---|---|
| D10 | | | | | | | Open |
