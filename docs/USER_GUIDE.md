# EWMP Portal User Guide

Full software usage for the three roles: **Lecturer**, **Head of Faculty** and **Admin (HR)**.
Live system: https://ewmp-portal.vercel.app · To run it on your own computer, see the [README](../README.md).

Contents: [1. Getting started](#1-getting-started) · [2. Lecturer](#2-lecturer) · [3. Head of Faculty](#3-head-of-faculty) · [4. Admin](#4-admin-hr) · [5. Form statuses](#5-form-statuses) · [6. Questions](#6-common-questions)

---

## 1. Getting started

### Signing in
1. Open the portal in a web browser (Google Chrome is recommended).
2. Enter your university email address and password, then select **Sign in**. Use the eye button in the password field to show or hide what you typed.
3. The portal opens the home page of your role. On the demo system you can also click one of the demo accounts listed on the sign in page (password `ewmp1234`).

![Sign in page](images/login.jpg)

### Finding your way around
- The **menu on the left** shows the pages of your role.
- The **academic year** switcher at the top changes the year you are looking at.
- The **bell** at the top right shows notifications: forms submitted, approved or returned, feedback received and deadline reminders. Click one to open the page it refers to; **Mark all read** clears the counter.
- **Profile** (bottom left) holds your name, NIK, position, study program and supervisor, which appear at the top of your EWMP form, and lets you **change your password**: enter the current password, the new one (at least 8 characters, different from the current one) and confirm it. The checklist shows which rule is not met yet.
- Pages **update by themselves**: when a notification arrives (the bell checks every 15 seconds) or when you come back to the tab, the page refreshes its data, so a status change made by someone else appears without reloading.
- **Sign out** is at the bottom left. A session stays signed in for up to seven days on the same browser.

![Change password](images/10-change-password.jpg)

---

## 2. Lecturer

### 2.1 Dashboard
The dashboard answers "where do I stand?":
- the **credit ruler** shows your credits for the year against the 30 to 36 credit target, in layers (draft, submitted, approved, final approved);
- **Still needed this year** and the **teaching load** against the 24 credit minimum;
- **Category caps per semester**, so you can see when a category is full;
- **Approval progress** of each semester (Fall, Spring, Summer), and a reminder banner when a deadline is close;
- **Feedback for your next semester** from your Head of Faculty or the Admin.

![Lecturer dashboard](images/f6a_dashboard.jpg)

### 2.2 Recording activities
1. Open **My EWMP form** and choose the semester tab (Fall, Spring or Summer).
2. Select **Add activity**.
3. Choose the **Category** and the **Activity**. The window shows only the fields that this activity needs (for example Course SKS and Students for a course, or the number of advisees for thesis supervision).
4. Fill in the values and an optional description and **evidence link** (a web address that starts with `http://` or `https://`, for example a Google Drive link to your SK or attendance list).
5. The **credit is calculated while you type**, with exactly the same rules as the old Excel workbook. A message in the **Check** line tells you when something is missing, for example the lab capacity of a practicum.
6. Select **Add activity** to save. Use the pencil and bin icons on a row to edit or delete it (deleting asks for confirmation).

**Limits.** Numbers cannot be negative and have sensible maximums (for example 0 to 12 SKS, 0 to 1000 students, 0 to 60 meetings). A value out of range is marked red with the limit underneath, the credit is hidden, and the save button stays disabled until it is corrected.

![Add activity window with live credit preview](images/f6b_add.jpg)
![Out of range values are refused](images/02-number-limits.jpg)

### 2.3 Submitting for review
1. When every activity of the semester is entered and no row shows a check message, select **Submit for review** (you may add a note for your reviewer).
2. The status becomes **Submitted** and your Head of Faculty is notified. The form is now locked.
3. If the deadline has passed you can still submit; the form is marked as late.

### 2.4 Fixing a form after submitting
- **Before your Head of Faculty has acted**: select **Withdraw to edit** and confirm. The form goes back to draft so you can change it, then submit it again.
- **After your Head has approved it**: ask your Head of Faculty or the Admin to return it to you.
- **Returned forms**: a red banner shows who returned the form and why, and flagged rows show the reviewer's note. Correct the rows and select **Resubmit for review**.

![Withdraw to edit](images/03-withdraw-button.jpg)
![A form reopened by the Admin, with the reason](images/09-lecturer-after-reopen.jpg)

### 2.5 Annual summary and feedback
- **Annual summary** shows your credits per category for the year, the caps, and the same indicators as the Summary sheet of the workbook.
- **Feedback** lists all feedback you received, with the semester it is meant for, what went well, what to focus on next, a priority area and a target.

---

## 3. Head of Faculty

### 3.1 Faculty overview
The home page lists every lecturer of your faculty with their credits for the year and the status of each semester. Open a lecturer to see their whole year.

### 3.2 Reviewing a form
1. Open **Review queue**. It lists only the forms of your own faculty that are waiting for you (the menu badge shows how many).
2. Select **Review** on a form. You see every activity with its inputs, calculated credit and check, the semester total, the category caps, the progress tracker and the history of the form.
3. To question a specific activity, select **Flag activity** on its row and write a note. The lecturer will see the note on that row.
4. Then either:
   - **Approve** (an optional comment can be added). Approval is not possible while any row is flagged. The form moves to the Admin; or
   - **Return for revision** with a comment explaining what to fix. The comment is required.

![Review screen](images/f7_review.jpg)

### 3.3 Changing your mind
While the Admin has not yet given the final approval, an approved form shows **"Changed your mind?"**. Select **Return for revision**, give the reason and confirm: your approval is removed and the form goes back to the lecturer.

![Taking back an approval](images/05-head-take-back.jpg)

### 3.4 Giving feedback
After a form is final approved it appears under **Give feedback**.
1. Select **Write feedback**.
2. Choose the **semester** and **academic year** the feedback is for (both required).
3. Write **What went well** and/or **What to focus on next** (at least one), and optionally a **Priority area** and **Target credits**.
4. Select **Send feedback**. The lecturer is notified and sees it on the dashboard.

![Feedback form with required fields](images/07-feedback-required.jpg)

---

## 4. Admin (HR)

### 4.1 Overview
Every lecturer's progress for the academic year. Two actions are at the top:
- **Send due reminders** notifies every lecturer who has not submitted and whose deadline is within the reminder days (the portal also does this automatically every hour);
- **Export CSV** downloads the results of the year for reporting.

### 4.2 Final approvals
**Final approvals** lists forms approved by a Head of Faculty. Open a form, check it, and select **Final approve**, or **Return for revision** with a comment. The Admin cannot approve a form that the Head has not approved.

### 4.3 Reopening a final approved form
If a mistake is found after the final approval (for example incomplete credits), open the form: the panel **"Found a mistake after approval?"** offers **Reopen for revision**. Write the reason (required) and select **Reopen and return to lecturer**. The credits no longer count as final, the lecturer and the Head are notified, and the form must pass both approvals again.

![Reopen panel](images/06-admin-reopen-panel.jpg)
![Reopen requires a reason](images/08-admin-reopen-confirm.jpg)

### 4.4 Points and rules
**Points & rules** shows all 59 rules of the workbook's Master_Rules sheet, grouped by category.
- Select a rule's pencil icon (**Edit points**) to change its base credit, divisor, standard capacity, maximum per row, the explanation shown to lecturers, or whether lecturers can choose it. **Add activity** creates a new rule.
- Each category's **maximum credits per semester** is edited in the category panel (**Save category**).
- Saving recalculates **only draft and returned forms**. Submitted and approved forms keep the credits they were submitted with.

![Points and rules](images/f8_rules.jpg)

### 4.5 Deadlines and targets
- **Targets**: minimum and maximum credits per year (30 and 36), minimum teaching credits (24), remedial minimum students (10), the current academic year (for example `AY2627`) and the reminder days (for example `7,3,1`). Select **Save targets**; impossible values (minimum above maximum, negative or huge numbers) are refused.
- **Submission windows**: the opening date and deadline of each semester. Type a new year (for example `AY2728`) to add its three semesters, change the dates and select **Save** on the row. Lecturers are notified when a deadline changes.

![Deadlines and targets](images/12-admin-target-limits.jpg)

### 4.6 Users
**Users** lists every account. **Add user** creates a lecturer, Head of Faculty or Admin (name, email, role, faculty or study program, starting password). Open a user to change their details, **reset a forgotten password**, or **deactivate** the account; a deactivated user can no longer sign in, but their forms are kept.

---

## 5. Form statuses

| Status | Meaning | Who can act |
|---|---|---|
| Draft | Being filled in | Lecturer edits and submits |
| Submitted | Waiting for the Head of Faculty | Lecturer can withdraw; Head approves or returns |
| Approved by Head | Waiting for the Admin | Admin final approves or returns; Head can take back |
| Final approved | Credits are final; feedback opens | Admin can reopen with a reason |
| Returned | Back with the lecturer, with a comment | Lecturer corrects and resubmits |

Every change of status is recorded in the form's **History** with the person, the time and the comment.

## 6. Common questions

- **Which activity should I choose?** The activity list follows the workbook's rules; the explanation under each rule says how it is calculated. Ask your Head of Faculty if unsure.
- **Why is the credit lower than expected?** Look at the Check line: the credit may be cut by the maximum per row or by the category cap per semester, exactly as in the workbook.
- **I cannot edit my form.** It is under review. Withdraw it if your Head has not acted yet, otherwise ask for it to be returned.
- **I forgot my password.** Ask the Admin to reset it under Users.
