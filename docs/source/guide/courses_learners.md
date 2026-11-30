---
title: Review Annotator Progress and Quiz Answers
short: Annotator progress
type: guide
tier: enterprise
order: 0
order_enterprise: 514
meta_title: Review Annotator Progress and Quiz Answers
meta_description: Track who has started, completed, or failed a course, export or import progress, reset progress, and review quiz answers.
section: "Courses"
parent_enterprise: "courses"
---

!!! error Enterprise
    Courses are available in Label Studio Enterprise. If you're using Label Studio Community Edition, see [Label Studio Features](label_studio_compare) to learn more.

The **Results** tab shows how each annotator and reviewer is doing in a course: whether they have started, how far they got, how they scored on quizzes, and whether they finished. From the same tab you can export progress, import completions from another system, reset progress so an annotator retakes the course, and read the answers an annotator gave on each quiz attempt.

## Who can see this

You can open the **Results** tab, and use everything on it, if you have the **Manage Courses** permission. By default, that is Owners, Administrators, and Managers. Annotators and Reviewers cannot see this tab. For details about changing who holds this permission, see [Courses permissions and availability](courses_permissions).

## Open the Results tab

1. In the left sidebar, click **Courses**.
2. Click the course you want to review.
3. Click the **Results** tab.

![Results tab showing each annotator's status, progress, and quiz results](/images/courses/course-learners.png)

!!! note
    The **Results** tab always shows progress for the live (published) version of the course, even if you are looking at an older version in the editor.

An annotator appears in the list after they start the course, complete it, or visit at least one page. Annotators who have never opened the course are not listed. If nobody has started yet, the tab shows **No annotators have started this course yet**.

## What the table shows

| Column | What it shows |
| --- | --- |
| **Annotator** | The annotator's avatar, name, and email. This column is always visible. |
| **Status** | The annotator's current status. See [Status labels](#Status-labels). Sortable. |
| **Progress** | A bar with one segment for each page, and the percentage of pages completed. Shows a dash if the course has no pages. Sortable. |
| **Quizzes** | The number of required quizzes the annotator passed out of the total, for example `2 / 3`. Click it to open a breakdown. Shows a dash if the course has no quizzes. |
| **Last Page** | The last page the annotator visited. Hover to see the module and page title together. Shows **Out of date** if the annotator's progress no longer matches the current course content. |
| **Course Started** | When the annotator started, in your browser's local time. Sortable. |
| **Course Completed** | When the annotator completed the course, in your browser's local time. Sortable. |
| **Duration** | The time between **Course Started** and **Course Completed**, for example `1d 2h 3m 4s`. Shows `over a month` for longer spans, and a dash if either date is missing. |

By default, the table is sorted by **Course Started**, newest first. Label Studio remembers which columns you show or hide.

### Quizzes breakdown

Click the quizzes count in a row (for example `2 / 3`) to open **Quizzes Overview**. It lists each quiz as `Page title: Quiz title`, split into two sections:

* **Required Quizzes**: quizzes the annotator must pass.
* **Practice (Optional)**: quizzes that don't affect completion.

Each row shows the score (or a dash if the annotator hasn't tried it) and one of **Not taken**, **Passed** or **Failed**, along with the number of attempts. Quizzes that only ask for acknowledgment show a check or a cross instead of a percentage.

The count in the **Quizzes** column includes required quizzes only. Click **View Quiz Answers** in the breakdown to open the annotator's answers.

### Status labels

| Status | What it means |
| --- | --- |
| **Not Started** | A progress record exists, but the annotator has not started or visited a page. This label is shown in the table but is not available as a filter. |
| **In Progress** | The annotator started the course, has not completed it, and has not run out of quiz attempts. |
| **Completed** | The annotator finished the course, no content has changed since, and every required quiz is passed. **Completed [Imported]** means the progress came from a CSV import. |
| **Requires Retake** | The annotator needs to take the course again. This happens when the course was republished with changed content after the annotator's progress was recorded, or when the annotator marked the course complete but not every required quiz is passed. |
| **Failed** | The annotator did not complete the course, and ran out of attempts on a required quiz without passing it. An annotator with this status stays blocked until you [reset their progress](#Reset-progress). |

## Search and filter annotators

Use the controls above the table to narrow the list:

* **Search annotators...**: Type part of a name or email. Matching is not case-sensitive.
* **Status**: Select one or more of **In Progress**, **Completed**, **Requires Retake**, and **Failed**.
* **Add Filter**: Add a date filter, either **Course Started** or **Course Completed**. Choose a date range in the picker. The picker also has a **Clear** button.
* **Never** (on **Course Completed** only): In the **Course Completed** picker, select **Never** to list annotators who have no completion date. You can either choose a date range or **Never**, but not both. The filter then shows as **Never completed**.

Click **Reset** to remove all filters, or click **Clear Filters** in the empty state that appears when no annotators match. The empty state reads **No annotators match the current filters**. Label Studio saves your filters for each course, and the page address includes them, so you can share a filtered view by copying the link.

## Export annotator progress

1. Click the **Annotators actions** menu (**...**) at the top right of the table.
2. Click **Export**.

Your browser downloads a CSV file named like `2026-01-15 0930 Course title Annotators.csv`.

The export includes **all** annotators that match your current search, status, and date filters, not only the current page or your selection. It includes only the columns that are currently visible in the table. **Name** and **Email** are always included. The other columns are **Status**, **Progress**, **Quizzes**, **Last Page**, **Course Started**, **Course Completed**, and **Duration**.

Some cells are formatted differently from the table:

* **Quizzes** lists one value for each quiz in course order: the percentage score, `passed` for an acknowledgment quiz, or empty if there is no result.
* **Last Page** shows `Module: Page`.
* **Course Started** and **Course Completed** are in UTC, in the format `YYYY-MM-DD HH:MM:SS`. The table shows your local time, so the two can differ.

If no annotators match your filters, Label Studio shows **No annotators to export**.

## Import progress from a CSV file

If annotators already completed this course somewhere else, you can import their completion so they aren't asked to take it again.

!!! note
    Importing **overwrites** the existing progress of each annotator it imports. Quizzes are marked as passed.

1. Click the **Annotators actions** menu (**...**), then click **Import**.
2. In the **Import Annotators** window, drag a CSV file onto the drop zone, or click to browse. The file can be up to 250 MB.
3. Click **Import Annotators**.
4. Review the **Summary** step, then click **Close**.

### File format

The file must be a `.csv` file with a header row and at least one data row. The window shows a sample file structure:

```
User,Username,Role,Progress,Score,Completion date,Time
"Name",email@domain.com,Learner,Completed,100.00%,"06/10/2026, 00:52:59","8h 47m 24s"
```

Label Studio reads these columns. Column names are not case-sensitive. Other columns, such as **Role**, are ignored.

| Information | Accepted column names | Required |
| --- | --- | --- |
| Annotator email | `Username` or `email` | Yes |
| Progress | `Progress` | Yes. Only rows where this is `Completed` are imported. |
| Completion date | `Completion date`, `completion_date`, or `completed_at` | Yes. Formats such as `MM/DD/YYYY, HH:MM:SS`, `YYYY-MM-DD HH:MM:SS`, and ISO dates are accepted. |
| Time spent | `Time` or `duration` | No. Use a format like `8h 47m 24s`. |

The file that **Export** downloads has different column names, so it is not meant to be imported as-is.

### What the import does

Label Studio imports a row only if the email belongs to a member of your organization, **Progress** is `Completed`, and the completion date can be read. For each imported annotator, Label Studio:

* Marks every page as visited and every quiz as passed with a score of 100% and one attempt.
* Sets **Course Completed** to the completion date from the file, and sets **Course Started** to that date minus the time spent. If there is no time, both dates are the same.
* Shows the annotator's status as **Completed [Imported]**.

The **Summary** step shows **N annotators imported**, where N is the number of annotators that were imported. If any rows were skipped, it shows **N rows skipped** and lists the emails under **Not in organization** and **Not completed in CSV**. Rows with an unreadable date or an empty email are counted in the total but are not listed.

If the import fails, Label Studio shows **Import failed. Check the CSV and try again.**

## Reset progress

Resetting progress makes an annotator take the course again. Use it to give an annotator another chance after a **Failed** status, or to require a retake for any other reason.

### Reset one annotator

1. In the annotator's row, click the **...** menu.
2. Click **Reset Progress**.
3. In the **Reset Progress?** dialog, click **Reset Progress** to confirm.

### Reset several annotators

1. Select annotators with the checkboxes. The checkbox in the header row selects every annotator that matches your current filters, across all pages.
2. Open the **Actions** menu in the toolbar above the table. When annotators are selected, its label shows the number selected with the generic wording "Members", for example **3 Members**.
3. Click **Reset Progress**.
4. In the **Reset progress for N annotators?** dialog, click **Reset Progress** to confirm.

When you select all annotators across pages, Label Studio checks the list again before it resets anything. If the annotators matching your filters changed since you opened the dialog, nothing is reset and you see **The annotators matching your filters changed, so nothing was reset. Review the list and try again.**

### What a reset clears and keeps

A reset clears:

* Pages visited, scores, and passed flags.
* **Course Started**, **Course Completed**, and time spent.
* Course completion, so the annotator is blocked again wherever the course is required.

A reset keeps the history of earlier quiz attempts, so **View Quiz Answers** still shows them.

After a reset, the annotator sees the course again the next time they try to label or review in a project that requires it. They start from the beginning. If an annotator already submitted a question sample for a quiz, the next attempt draws a new one.

A reset is the only way to unblock an annotator whose status is **Failed**.

## Review quiz answers

You can read exactly what an annotator answered on each quiz attempt.

1. In the annotator's row, click the **...** menu and then click **View Quiz Answers**. You can also click the quizzes count and then **View Quiz Answers**.
2. The **Quiz Answers** window opens, titled **Quiz Answers: Name**, where Name is the annotator's name or email.

![Quiz Answers window showing attempts, scores, and answers for one annotator](/images/courses/course-quiz-answers.png)

### Which quizzes appear

Only quizzes that the annotator must pass appear here. Practice quizzes and acknowledgment quizzes are not shown. If an annotator has not submitted a required quiz yet, you see **No must-pass quiz attempts to show**.

If a quiz was deleted from the course after an annotator attempted it, its section is labeled **Removed from course**.

### What each quiz shows

Each quiz has a heading in the form `Page title / Quiz title` and four summary cards:

| Card | What it shows |
| --- | --- |
| **Attempts** | How many attempts the annotator made. |
| **Last score** | The score of the most recent attempt. |
| **Best score** | The highest score across attempts. |
| **Latest result** | **Passed** or **Failed** for the most recent attempt. |

Below the cards, each attempt is a collapsible panel, newest first. The most recent attempt is open by default. The header shows the attempt number, **Retake** and the retake number if the annotator retook the whole course, the date and time, the score, and a **Passed** or **Failed** label.

Each attempt has a table with these columns:

* **Question**: The question text.
* **Answer**: What the annotator chose. Ordering questions list the annotator's order as numbered items, and column matching questions show pairs as `Left → Right`. A skipped question shows **No answer**.
* **Correct answer**: A check mark if the annotator was right. If they were wrong, the row is highlighted and shows the correct answer.

If a quiz uses **Questions Per Attempt**, the table lists only the questions that the annotator saw on that attempt.

### Answers not recorded

Older attempts may not have individual answers saved:

* **N earlier attempt(s): answers not recorded** appears when an annotator made attempts before answers were recorded.
* **Answers not recorded** appears for an attempt where only the outcome was saved. It shows the score, the result, the date, and whether each question was right or wrong, but not what the annotator answered.

### If the window doesn't open

* **You don't have permission to view quiz answers** means your role does not include **Manage Courses**.
* **Failed to load quiz answers** means something went wrong loading the history. Click **Try again**.

## Related topics

* [Create a course](courses_create)
* [Add quizzes to a course](courses_quizzes)
* [Annotator experience](courses_learner_experience)
* [Courses permissions and availability](courses_permissions)
