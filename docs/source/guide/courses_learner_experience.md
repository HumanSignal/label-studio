---
title: Annotator Experience
short: Annotator experience
type: guide
tier: enterprise
order: 0
order_enterprise: 515
meta_title: Annotator Experience
meta_description: What annotators and reviewers see when a project requires a course, how they take quizzes and finish, and how My Courses works.
section: "Courses"
parent_enterprise: "courses"
---

!!! error Enterprise
    Courses are available in Label Studio Enterprise. If you're using Label Studio Community Edition, see [Label Studio Features](label_studio_compare) to learn more.

This page describes what annotators and reviewers see when they take a course. If you manage courses, use it to understand what your team experiences. If you are an annotator or reviewer, use it as a guide to completing a course and getting back to your work.

## When a course blocks your work

A project can require you to complete a course before you start working. When that happens, the course takes over the screen in place of the page you tried to open. You can't reach the page underneath until you complete the course.

A course blocks you only when all of the following are true:

* The project uses **Courses** as its **Instruction Format**.
* A published course is assigned to the project.
* The course is set to require your role (**Annotators** or **Reviewers**).
* You haven't completed the course yet, or the course changed since you last completed it.

The pages that a course blocks depend on your role in the project:

| Your role in the project | Pages blocked until you finish the course |
| --- | --- |
| Annotator | Data Manager and Label Stream |
| Reviewer | Data Manager, Label Stream, and Review Stream |

Owners, Administrators, and Managers are never blocked.

If a project has more than one required course, Label Studio shows them one at a time, in the order they are listed in the project's course list. After you finish one, the next required course appears. When none remain, you land on the page you originally opened.

If a manager assigns or republishes a course while you are working, the next time you load tasks the page can be replaced by the course.

## Start or resume a course

When a required course appears, you first see an introduction screen with the course's cover image, the line **The following course must be completed for this project**, the course title, a summary, and an estimated duration.

![Prompt shown to an annotator who must complete a course before labeling](/images/courses/course-gate-prompt.png)

Click **Start Course** to begin on the first page. If you already made progress, the button reads **Resume Course** and takes you back into the course.

## Move through the course

![A course page as an annotator sees it, with the page list on the left and the progress bar at the top](/images/courses/course-player.png)

The course opens in a full-screen player:

* The title is at the top, with **N of M pages completed** and a progress bar.
* The **Course pages** list on the left shows the page titles.
* **Previous** and **Next** at the bottom move between pages. **Previous** is not shown on the first page.

Navigation follows these rules:

* You move forward one page at a time.
* You can't go to the next page while the current page has a required quiz that you haven't passed. A banner says **Complete all quizzes on this page to continue to the next page.**
* You can go back only to pages you already visited.
* After you complete the course, all pages are open for review.

If a course has no pages, you see **This course has no pages yet.** If the course can't be opened, you see **This course could not be loaded.**

## Take a quiz

Quizzes appear inside course pages. A course can include required quizzes, which you must pass to continue, and practice quizzes, which are optional. Questions can be single choice, multi-select, column matching, or ordering.

![An annotator answering quiz questions](/images/courses/course-quiz-learner.png)

1. Answer every question.
2. Click **Submit answers**. For a quiz that only asks you to confirm, the button reads **Submit**.
3. Read the result.

### Quiz results

| Result | What you see |
| --- | --- |
| Passed | A **Congratulations!** banner: **You've successfully passed this quiz with NN% (X of Y correct).** If the quiz hides scores, the score part is left out. |
| Not passed | **Not passed — score NN%. Review your answers and try again.** If the quiz hides scores and answers, you see only **Not passed.** From your second attempt, the attempt number is shown. |
| Acknowledgment | **Acknowledged. Your answer has been recorded.** |
| Could not save | **Could not save quiz answers. Please try again.** or **This quiz could not be saved. Refresh the page and try again.** |

![An annotator's quiz result after a failed attempt](/images/courses/course-quiz-failed.png)

### Retry a quiz

After a failed attempt, click **Try again**.

Some quizzes make you wait between attempts. In that case you see **You can retry this quiz in** followed by a countdown, and **Available on** the date and time. When the wait is over, the message changes to **You can retry this quiz now**. Click **Retry Quiz** to start another attempt. If the quiz limits attempts, the message also shows how many attempts remain.

### If you run out of attempts

If a required quiz has a maximum number of attempts and you use them all without passing, a dialog titled **You didn't pass this course** appears. It says that you did not pass a required quiz within the allowed maximum number of attempts.

Click **Exit** (or **Exit Course**) to leave. You can't close the dialog any other way.

You stay blocked from the pages the course protects until a project manager or administrator [resets your progress](courses_learners#Reset-progress). Contact your team lead if this happens. After the reset, you take the course again from the beginning.

## Finish the course

There is no separate completion screen. On the last page, the final button depends on where you opened the course:

* In a project, the button reads **Start Labeling →**.
* If you opened the course from **My Courses**, with no project, the button reads **Complete Course**.

The button is disabled until every required quiz in the course is passed. When you click it, Label Studio records the course as complete and takes you onward:

* Where the course blocked you, the blocked page opens, or the next required course appears.
* If you opened the course on demand (see the next section), you go to the project's labeling page.
* If you opened it from **My Courses** (with no project), Annotators and Reviewers return to **My Courses**.

### Come back to a course you completed

When you reopen a completed course, it opens in review mode. All pages are available and you can search the course. If a manager changed pages after you completed the course, a **This Course Was Updated** notice lists the pages to review.

If the course changed enough that your progress is out of date, you must retake it. The course then blocks the required pages again.

If a course was removed or unpublished while you were working, you see **Course no longer available** and **It may have been removed or unpublished.** Click **OK** to continue.

## Open a course on demand

A course can be set to **View on demand**, so you can reopen it at any time without waiting for it to block you.

When one or more courses in the project are set to **View on demand**, a book icon, **View project courses**, appears in the bottom bar of the labeling interface and the Review Stream.

1. Click the **View project courses** button in the bottom bar.
2. Select a course from the **Project courses** menu.

![The View project courses menu in the labeling bottom bar](/images/courses/project-courses-button.png)

The course opens in a **new browser tab**. If your browser blocks the new tab, you see **Your browser blocked the course window. Allow pop-ups for this site, then try again.** Allow pop-ups for the site and try again. Use the close button to leave the course when you're done.

!!! note
    Only published courses appear in the menu. If no course in the project is set to **View on demand**, the button is not shown.

## My Courses

**My Courses** is a page that lists the courses available to you, so you can start, resume, or review them in one place.

![My Courses page with the To Do and Done tabs](/images/courses/my-courses.png)

### Who sees My Courses

Access to **My Courses** depends on the **Access My Courses** permission, which is off for every role until an Owner turns it on. If it is off for your role, the page isn't available to you. You don't need this permission to take a course that a project requires. Required courses always appear when they block you.

Where you find **My Courses** depends on your role:

* Annotators and Reviewers, when the permission is on, see **My Courses** in the left sidebar.
* People with the **Manage Courses** permission open it from the sidebar inside the **Courses** page, below **All Courses**.

For more information, see [Courses permissions and availability](courses_permissions).

### Which courses appear

A course appears only if it is published in your organization and one of these is true:

* **Standalone course:** the course has **Allow standalone access** turned on. If the course belongs to a workspace, you must have access to that workspace.
* **Project course:** the course is assigned to a project you belong to, and the project uses **Courses** as its **Instruction Format**. Projects that are done don't count.

### What the page shows

At the top, a banner shows a progress ring and a short message that changes with your progress, such as **Ready when you are!**, **Keep it going!**, or **You're all caught up!**. When there is a course you started and haven't finished, a section titled **Pick up where you left off** appears under the banner.

The page has two tabs, each with a count:

| Tab | What it contains |
| --- | --- |
| **To Do** | Courses you haven't finished, including those that need a retake. |
| **Done** | Courses you completed, and courses you failed. |

Each course card shows:

* A status badge: **Not Started**, **In Progress**, **Completed**, **Requires Retake**, or **Failed**.
* The course title, summary, and estimated duration.
* **Unlocks N project(s)**, for courses you haven't finished. Hover to see which projects.
* A progress bar with a percentage. Failed courses show **Not passed**.
* A button, which depends on the course status:

| Course status | Button |
| --- | --- |
| Not started | **Start Course** |
| In progress | **Resume Course** |
| Completed | **Review Course** |
| Requires retake | **Retake Course** |
| Failed | **View Course** (disabled) |

A failed course card can't be opened. A project manager or administrator must [reset your progress](courses_learners#Reset-progress) first.

## Differences between annotators and reviewers

Annotators and reviewers use the same course player, quizzes, and result messages. They differ in which pages a course can block, and the manager chooses per role whether a course is required.

| | Annotators | Reviewers |
| --- | --- | --- |
| Pages a required course blocks | Data Manager and Label Stream | Data Manager, Label Stream, and Review Stream |
| How a manager makes the course required | Turn on **Annotators** under **Who must complete this course?** in the course **Settings** tab | Turn on **Reviewers** in the same section |
| Course player, quizzes, retries, and results | Same | Same |
| **View project courses** button | Available when a course in the project is set to **View on demand** | Available when a course in the project is set to **View on demand**, including in the Review Stream |
| **My Courses** | Available only with the **Access My Courses** permission | Available only with the **Access My Courses** permission |

## Related topics

* [Require courses for a project](courses_assign)
* [Add quizzes to a course](courses_quizzes)
* [Review annotator progress and quiz answers](courses_learners)
* [Courses permissions and availability](courses_permissions)
