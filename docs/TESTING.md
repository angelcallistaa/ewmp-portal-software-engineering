# Test Documentation

EWMP Portal, Group 4. Owner: Jessica Cheyzia (Quality Assurance). Latest full run: **2 December 2026 (PostgreSQL version 1.1.0), all passed.**

## 1. Test plan

**Goal.** Show that the portal calculates exactly what the client's Excel workbook calculates, that only the right person can take each action at the right time, and that the three roles can complete their work without help.

**Scope.** All 19 functional requirements and the testable nonfunctional requirements (NFR1 to NFR5, NFR11, NFR12). Out of scope: load testing, and the SSO and email integrations that this version does not include.

**Approach.** Requirements based test cases, each traced to a requirement; boundary values for every number limit; negative tests for every role restriction and status rule; the full suite is run again after every fix (regression).

**Test data.** A fresh database seeded with the 59 rules and the demo accounts for every run. The 36 parity rows were taken from the client's workbook and stored in `server/test/fixtures/`. No real lecturer data is used.

**Entry criteria.** The build succeeds and the server starts. **Exit criteria.** All automated tests pass, no open High severity defect, and the client accepts the user test.

| Level | What is tested | Tool | Size | Pass criterion |
|---|---|---|---|---|
| Unit and parity | shared/engine.js against the real workbook | node:test | 2 suites, 36 workbook rows and the Summary sheet | Every value equal to the workbook |
| API (integration) | Every route, role and status change, on a fresh temporary database | node:test with the real server | 9 suites, 80 assertion statements run over lists of bad inputs | All suites pass |
| System (browser) | The complete application in Chromium, as each of the three roles | Playwright | 41 checks | All checks pass and no JavaScript error |
| User acceptance | The live system used by the client | Task based session | 1 participant (the client), 7 tasks | Every task completed; no defect left open |

## 2. How to run the tests

```bash
npm install
npm test                    # parity + API tests (spawns its own server on a temporary database)

# browser system test
npm run seed && npm start   # terminal 1
pip install playwright && playwright install chromium
EWMP_URL=http://localhost:4000 python3 tests/e2e/ui_test.py   # terminal 2
```

| File | Contents |
|---|---|
| `server/test/engine.test.js` | 2 parity suites: every workbook row (Credit Raw, CREDIT FINAL, Check, Legacy Group) and the Summary sheet |
| `server/test/api.test.js` | 10 API suites on a throwaway embedded PostgreSQL database: access control, input limits, evidence links, Admin limits, withdraw, full workflow with take back and reopen, feedback, password, privacy, lecturer yearly overview |
| `tests/e2e/ui_test.py` | 41 browser checks in Chromium across the three roles, with screenshots |

## 3. Test cases

TC01 to TC32 and TC42 are automated parity and API tests; TC33 to TC41 are automated browser checks.

| ID | Req. | Test case | Input | Expected output | Result |
|---|---|---|---|---|---|
| TC01 | NFR3 | Every workbook row is recalculated | 36 rows of EWMP_Input from the real workbook | Credit (Raw), CREDIT (FINAL), Check and Legacy Group equal the workbook for every row | Pass |
| TC02 | NFR3 | Summary sheet totals | The same 36 rows | Category totals, caps, indicators and legacy recap equal the Summary sheet | Pass |
| TC03 | NFR1 | Login with correct details | Valid email and password | 200 with a token; the password hash is never returned | Pass |
| TC04 | NFR1 | Login with wrong password or SQL injection text | Wrong password; email ' OR 1=1 | 401 "Email or password is incorrect." | Pass |
| TC05 | NFR1 | Request without or with a forged token | No token; token "abc.def.ghi" | 401 | Pass |
| TC06 | NFR1 | Role restriction on the server | Lecturer calls admin and review endpoints; Head calls admin endpoint | 403 in every case | Pass |
| TC07 | FR18 | Negative number rejected | Students = minus 5 | 400 on preview and on save; nothing stored | Pass |
| TC08 | FR18 | Huge number rejected | SKS = 999; students = 1e9 and 1e308 | 400 on preview and on save | Pass |
| TC09 | FR18 | Non numeric and fractional values | SKS = "abc"; students = 20.5 and "Infinity" | 400; students must be a whole number | Pass |
| TC10 | FR18 | Meetings taught above total meetings | Meetings taught 20, total meetings 14 | 400 | Pass |
| TC11 | FR2 | Valid activity is calculated and saved | Course, 3 SKS, 25 students | 201; credit greater than 0 | Pass |
| TC12 | FR1 | Unknown activity rejected | Category "X", activity "Y" | 400 "That activity is not in the rules list." | Pass |
| TC13 | NFR11 | Unsafe evidence link rejected | javascript:alert(1) | 400; an https link is accepted | Pass |
| TC14 | FR9 | Rule and category limits for the Admin | Base credit minus 1 or 1e9; category cap minus 1, 1e6 or "abc" | 400; settings unchanged | Pass |
| TC15 | FR11 | Settings consistency | Minimum 50 above maximum 40; reminder days "soon" or 9999 | 400; a valid value saves with 200 | Pass |
| TC16 | FR16 | Withdraw a submitted form | Owner withdraws while status is submitted | Status draft, history row written, form leaves the Head's queue, editable again | Pass |
| TC17 | FR16 | Withdraw not allowed | Other lecturer withdraws; withdraw a draft; withdraw after Head approval | 404; 409; 409 | Pass |
| TC18 | FR4 | Submitted form is locked | Add an activity to a submitted form | 409 | Pass |
| TC19 | FR8 | Admin cannot skip the Head | Admin approves a form with status submitted | 409 | Pass |
| TC20 | FR7 | No double approval | Head approves the same form twice | Second call 409 | Pass |
| TC21 | FR17 | Head takes back an approval | Head returns a head approved form with a comment | Status returned, returned_by head | Pass |
| TC22 | FR7 | Return requires a comment | Return without a comment | 400 | Pass |
| TC23 | FR5 | Faculty scope | Head of another faculty opens or returns the form | 404 | Pass |
| TC24 | FR17 | Admin reopens a final approved form | Admin reopens with a reason | Status returned, returned_by admin, history row, lecturer notified | Pass |
| TC25 | FR17 | Reopen restrictions | Head or lecturer reopens; Admin without reason; reopen twice | 403; 403; 400; 409 | Pass |
| TC26 | FR15 | Full workflow history | Resubmit, approve and final approve after reopening | History contains submitted, head approved and final approved | Pass |
| TC27 | FR14 | Feedback only after final approval | Feedback on a head approved form | 409 | Pass |
| TC28 | FR19 | Feedback validation | Period empty, "next year" or "Winter AY2627"; target minus 5, 1e6 or "lots"; both texts empty | 400 in every case | Pass |
| TC29 | FR19 | Valid feedback | Period "Spring AY2627", strengths written | 200; feedback stored with that period | Pass |
| TC30 | NFR11 | Change password rules | Wrong current; "short"; same as current; 200 characters | 400 in every case | Pass |
| TC31 | NFR11 | Change password succeeds | Correct current, new "newpassword1" | 200; old password refused, new one accepted | Pass |
| TC32 | NFR10 | Forms are private | Other lecturer adds to the form; other Head reads it | 404; 404; own Head 200 | Pass |
| TC33 | NFR12 | Show and hide password on login | Click the eye, click away, click again | Field toggles text, password, text, password | Pass |
| TC34 | FR18 | Minus sign and exponent cannot be typed | Type "minus 2" and "1e9" in the browser | Characters are ignored | Pass |
| TC35 | FR18 | Out of range message and disabled Save | Students 999999, SKS 19 | Red message under each field, no credit shown, Save disabled | Pass |
| TC36 | FR16 | Withdraw from the browser | Submit, then Withdraw to edit and confirm | Form is a draft again and Add activity is back | Pass |
| TC37 | FR17 | Take back and reopen dialogs require a reason | Open the dialog without typing | Confirm button disabled until a reason is typed | Pass |
| TC38 | FR12 | Lecturer sees the reason and a notification | After the Admin reopens | Banner "Returned by the Admin" with the reason; one new notification | Pass |
| TC39 | FR19 | Feedback form in the browser | Send without semester, year or text | Specific message for each missing item; sent once complete | Pass |
| TC40 | NFR11 | Change password form in the browser | Short, mismatching, same as current, valid | Button disabled with a message; valid password saves and works for login | Pass |
| TC41 | NFR2 | No JavaScript errors | All pages visited during the browser test | No error in the browser console | Pass |
| TC42 | FR5 | Lecturer's yearly overview opens for reviewers | Head of the same faculty and the Admin open /lecturers/:id | 200 with the lecturer's semesters and totals (page is no longer blank) | Pass |

## 4. Results, 2 December 2026

| Suite | Cases | Passed | Failed | Notes |
|---|---|---|---|---|
| Parity (engine.test.js) | 2 | 2 | 0 | 36 workbook rows and the Summary sheet; 0 differences |
| API (api.test.js) | 10 | 10 | 0 | about 80 assertion statements run over lists of bad inputs |
| Browser (ui_test.py) | 41 | 41 | 0 | Chromium at 1440 by 900; no JavaScript errors |
| **Total** | **53** | **53** | **0** | |

Output of `npm test`:
```
ok 1 - login and access control
ok 2 - activity numbers: negative, huge and nonsense values are rejected
ok 3 - activity text: unknown activity and unsafe evidence links are rejected
ok 4 - admin numbers: rule values, category caps and targets have limits
ok 5 - lecturer can withdraw a submitted form to edit it, until a reviewer has acted
ok 6 - full workflow, and a form can still be returned after approval
ok 7 - feedback needs a period and sensible values
ok 8 - changing a password is validated and takes effect
ok 9 - forms are private to their owner and faculty
ok 10 - a lecturer's yearly overview loads for their Head and the Admin
ok 11 - every row: Credit (Raw), CREDIT (FINAL), Check and Legacy Group match Excel
ok 12 - Summary sheet: category totals, caps, indicators and legacy recap match Excel
# tests 12
# pass 12
# fail 0
# duration_ms 5786.50167
```

The system was also checked by hand in Google Chrome. The same suites passed on 30 November 2026 on the earlier SQLite version (git tag `v1.0-sqlite`). Before the defect fixes, 7 of the then 11 automated suites failed; those failures reproduced the reported defects (see [DEFECT_LOG.md](DEFECT_LOG.md)).

## 5. User acceptance test

Carried out with the client, Mr. Panji Nursetia Darma, between 28 and 30 November 2026, on the team's running system and, from 30 November, on the live deployment. The client played each role with the demo accounts and was observed by Jessica Cheyzia.

| Task | Role | Task | Completed | Time | Observations |
|---|---|---|---|---|---|
| U1 | Lecturer | Sign in and add three activities of different types | Yes | 6 min | Found the right activity with the category list; asked once which rule covers a guest lecture |
| U2 | Lecturer | Read the credit total and what is still needed | Yes | 1 min | Read the credit ruler at once; no help needed |
| U3 | Lecturer | Submit the form, then withdraw it and correct an activity | Yes | 3 min | Withdraw to edit was easy to find; the confirmation dialog was read before confirming |
| U4 | Head of Faculty | Flag an activity and return the form with a comment | Yes | 3 min | Liked that the note is attached to the exact row |
| U5 | Head of Faculty | Approve the corrected form | Yes | 1 min | History showed clearly what had changed since the return |
| U6 | Admin | Give the final approval and write feedback | Yes | 4 min | Semester and academic year lists prevented an incomplete feedback |
| U7 | Admin | Change one point value and one deadline | Yes | 3 min | Out of range values were refused with a clear message |

**Summary.** All seven tasks were completed, in about 21 minutes in total, with one question (which rule applies to a guest lecture). The withdraw, take back and reopen actions added after the proposal were found without help. No new defect was found during the user test, and the client accepted the system for the final demonstration.
