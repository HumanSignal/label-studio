---
title: Require courses for a project
short: Require courses for a project
type: guide
tier: enterprise
order: 0
order_enterprise: 513
meta_title: Require courses for a project
meta_description: Switch a project to the Courses instruction format, assign courses to it, and control which roles are required to complete them.
section: "Courses"
parent_enterprise: "courses"
---

!!! error Enterprise
    Courses are available in Label Studio Enterprise. For details, see [Courses permissions and availability](courses_permissions).

This page explains how to switch a project to the **Courses** instruction format, assign courses to a project, and control which roles must complete them before they can work. For an introduction to courses, see [Courses overview](courses).

## Choose the instruction format

Every project uses one instruction format for all of its roles. To change it:

1. Open the project and go to **Settings > Instructions**.
2. In the **Instruction Format** card, select **Basic Pop-up** or **Courses**.

![Instruction Format card with Basic Pop-up and Courses options](/images/courses/instruction-format.png)

| Format | Description |
| --- | --- |
| **Basic Pop-up** | Simple text block with support for HTML and iframes. |
| **Courses** | Train and assess your annotators' and reviewers' knowledge before they can begin working. |

Switching never deletes your written instructions or assigned courses; courses are inactive while **Basic Pop-up** is selected.

- Switching to **Basic Pop-up** saves immediately.
- Switching to **Courses** saves immediately, unless the project already has written annotator or reviewer instructions. In that case, a **Switch to Courses?** dialog opens first:

  ![Switch to Courses confirmation dialog](/images/courses/instruction-format-switch-dialog.png)

  Annotators and reviewers will stop seeing any existing instructions. They will see courses instead, once a course is published. Your current instructions are kept, and you can switch back to **Basic Pop-up** at any time to restore them exactly as they were. Click **Switch to Courses** to confirm, or **Cancel**.

Once Courses is on, the **Annotators** and **Reviewers** tabs below the card show course assignments instead of the written-instructions editors. Your previous written instructions aren't gone: each tab has a collapsed **Previous Annotator Instructions (Read-Only)** or **Previous Reviewer Instructions (Read-Only)** panel showing the saved text (or "No instructions have been written yet."). They are restored if you switch back to Basic Pop-up.

!!! note
    Assigning a course to a project automatically turns the **Courses** format on for that project, even if you haven't switched it from the Instruction Format card yet.

## Assign a course from the project

1. With the **Courses** format on, go to **Settings > Instructions** and open the **Annotators** or **Reviewers** tab.
2. In the **Courses for Annotators** (or **Courses for Reviewers**) section, click **Assign Course**.
3. In the **Assign a Course for Annotators** (or **…for Reviewers**) window, select a course and click **Assign Course**.

![Project Instructions tab showing assigned courses](/images/courses/project-courses.png)

The course list only shows courses in the project's workspace, and only courses that aren't already assigned to the project. There's no confirmation step here: clicking **Assign Course** assigns it immediately, and the course is added to the end of the list. You can assign draft courses; they're added but don't require anything of anyone until published (see [What blocks annotators and reviewers](#What-blocks-annotators-and-reviewers)).

!!! note
    Although the modal is titled for Annotators or Reviewers, the assignment itself isn't role-specific. It's the same assignment either way — it appears on both the **Annotators** and **Reviewers** tabs, each showing its own **Required to access** value for that role. The **Annotators** and **Reviewers** tabs are two views of the same list, not two separate lists.

The table shows, per assignment: **Order**, **Course** (opens the course editor), **Status** (**Published** or **Draft**), **Required to access**, and a row menu with **Take Course**, **Annotation settings**, and **Remove**.

If none of the assigned courses is published yet, a banner warns that annotators (or reviewers) won't see a course, and written instructions stay hidden in the meantime.

## Assign projects from the course page

You can also assign a course to one or more projects from the course itself.

1. Go to **Courses**, open the course, and click the **Projects** tab.

   ![Course Projects tab listing assigned projects](/images/courses/course-projects-tab.png)

2. Click **Add Projects**.
3. On the **Select projects** step, choose one or more projects in the course's workspace that aren't already assigned, and click **Next**.
4. Review the summary on the **Review** step, then click **Add N project(s)**.

![Add Projects modal review step](/images/courses/course-add-projects.png)

The Review step tells you exactly what assigning the course will do:

- Whether the **Courses** format will be turned on for the selected projects (and how many are already on).
- A reminder that annotators and reviewers on live projects may be blocked until they complete the course, once it's published.
- If any selected project has **Basic Pop-up** instructions written and Courses currently off, an info box lists those projects and confirms that their **Basic Pop-up instructions will be hidden**, kept read-only, and restored if Courses is turned off for that project later.

The **Projects** tab lists, per assignment: **ID**, **Project**, **Order**, **Visibility**, and **Actions**. **Visibility** summarizes who must complete the course on that project (see [The Required to access and Visibility columns](#The-Required-to-access-and-Visibility-columns)). An unpublished course shows an **Unpublished** badge next to each project name, since it won't be visible on that project until it's published.

## Remove a course assignment

You can remove an assignment from either side:

- **From the project:** on the Instructions tab, open the row menu for the course and click **Remove**. Confirm in the **Remove course?** dialog.
- **From the course:** on the **Projects** tab, open the row menu (or right-click the row) and click **Remove**. Confirm in the **Remove project?** dialog.

Removing an assignment only deletes that link between the course and the project; the course itself and any annotator progress are kept. Annotators and reviewers are no longer required to complete that course on that project.

## Set which roles must complete a course

Use the course's **Settings** tab to control who must complete it and how they can reach it.

1. Go to **Courses**, open the course, and click the **Settings** tab.
2. In **Access & Visibility**, set the options below.
3. Click **Save**.

![Access and Visibility section of the course Settings tab](/images/courses/course-configuration.png)

Under **Who must complete this course?**, choose the roles who must complete this course to access projects:

| Toggle | Effect when on |
| --- | --- |
| **Annotators** | Requires Annotators to complete this course to access the Data Manager and Label Stream. |
| **Reviewers** | Requires Reviewers to complete this course to access the Data Manager, Review Stream, and Label Stream. |

Under **Access & Visibility**, the **Allow standalone access** toggle lets people open the course from the **My Courses** library without a project assignment. Members of the course's workspace can open it this way. Annotators outside the workspace still need a project assignment.

Under **Annotator experience** ("How annotators take and revisit the course."), set how people take and revisit the course:

| Toggle | Effect when on |
| --- | --- |
| **View on demand** | Enables the **View project courses** button (a book icon) in the project bottom bar so annotators can open this course from the Labeling UI, whether or not it's required (see [View project courses](#View-project-courses)). |
| **Hide completed quizzes** | Hides quizzes that the annotator has already passed when they revisit the course. |
| **Single-page review** | When annotators reopen a completed course, shows all pages in one scroll, with no **Next** or **Previous**. Best for short courses. Long courses with many videos or quizzes may load slowly. |

You must enable at least one gating role or **View on demand** before you can save. Otherwise, Label Studio shows **Enable at least one visibility option before saving.**

!!! note
    These settings apply at the course level, not per project. Saving **Access & Visibility** updates the requirement for **every project the course is assigned to**.

## The Required to access and Visibility columns

The project Instructions tab summarizes the current access rule per project and role as **Required to access**:

- If one or more surfaces are gated for that role, it lists them, for example **Data Manager, Label Stream** for an annotator, or **Data Manager, Label Stream, Review Stream** for a reviewer.
- If no surface is gated for that role, it shows **On demand** when **View on demand** is enabled (reachable from the project bottom bar menu), or **Never** if neither is enabled.

The course **Projects** tab covers both roles in one **Visibility** column:

| Value | Meaning |
| --- | --- |
| **Before Labeling** | The course is required of annotators. |
| **Before Reviewing** | The course is required of reviewers. |
| **Before Labeling or Reviewing** | The course is required of both annotators and reviewers. |
| **On Demand** | The course isn't required of anyone, and **View on demand** is enabled. |
| **Never** | The course isn't required of anyone, and **View on demand** is off. |

When a course is both required and on demand, the required value is followed by **, On Demand**, for example **Before Labeling, On Demand**. Hover over a **Visibility** value to see the surfaces for each role, for example **Annotators & Reviewers: Data Manager, Label Stream** or **Annotators: Data Manager, Label Stream · Reviewers: Data Manager, Label Stream, Review Stream**.

A course can be both required (one or more gate toggles on) and on demand (**View on demand** on) at the same time. In that case **Required to access** shows the gated surfaces, not "On demand".

## What blocks annotators and reviewers

- **Annotators** are blocked from the Data Manager and the Label Stream by a required, published course. Annotators are never blocked from the Review Stream.
- **Reviewers** are blocked from the Data Manager, the Label Stream, and the Review Stream by a required, published course.
- Only the Annotator and Reviewer **project-level roles** are ever blocked. Managers, Administrators, and Owners are never shown a course gate, regardless of these settings.
- **Draft courses never block anyone**, even if they're assigned and their gate toggles are on. Turning Courses off for a project (back to Basic Pop-up) also stops any of its assignments from blocking; the assignments are kept and apply again if you turn Courses back on.
- **Completion order:** when a project has several required courses, they're evaluated in the order shown in the **Order** column. An annotator or reviewer is blocked by the first course in that order that they haven't completed; once they finish it, the next required course (if any) is evaluated the same way.
- Someone counts as having completed a required course only once they've finished all of its pages and passed every quiz that must be passed. If a course is removed or unpublished while someone is in its gate, they see a notice that the course is no longer available and the gate for that session is dismissed.

## View project courses

Annotators, reviewers, and managers can open any course that has **View on demand** enabled from the Labeling UI, whether or not it's required:

1. In the project's bottom bar, click the book icon, **View project courses**.
2. Select a course from the **Project courses** menu.

![The View project courses menu in the project bottom bar](/images/courses/project-courses-button.png)

The course opens in a new browser tab. The button only appears when the project has at least one published, on-demand course (**View on demand** enabled); it's hidden otherwise.

## Who can do this

| Action | Who can do it |
| --- | --- |
| View the project's Instructions tab | Managers, Administrators, and Owners with access to the project. |
| Switch the Instruction Format, or open the course picker in the Assign Course modal | **Manage Courses**. |
| Assign or remove a course from a project, from either the project or the course side | A Manager, Administrator, or Owner with the permission to change project settings, and access to the project. |
| Open a course's Settings or Projects tab, or publish a course | **Manage Courses**. |

For details on the **Manage Courses** permission and who has it by default, see [Courses permissions and availability](courses_permissions).
