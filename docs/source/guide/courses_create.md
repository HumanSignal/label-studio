---
title: Create a course
short: Create a course
type: guide
tier: enterprise
order: 0
order_enterprise: 392
meta_title: Create a course
meta_description: Create, import, edit, preview, publish, and manage courses in Label Studio Enterprise.
section: "Train & Certify Annotators"
parent_enterprise: "courses"
---

!!! error Enterprise
    Courses are available in Label Studio Enterprise. For details, see [Courses permissions and availability](courses_permissions).

This page explains how to create a course, build its content, publish it, and manage it afterward. You need the **Manage Courses** permission to do any of this. For an introduction to courses, see [Courses overview](courses).

## Open the Courses page

From the left menu, click **Courses**. The page lists the courses you can access.

![Courses page with the course library in table view](/images/courses/courses-library.png)

Use the sidebar to switch between **All Courses** and a specific workspace under **Workspaces**. If your role also has access to **My Courses**, it appears here too. See [Courses permissions and availability](courses_permissions).

You can search courses by title, sort them, and switch the display between cards and a table.

| Control | Description |
| --- | --- |
| **Search&nbsp;courses** | Filters the list as you type. |
| Sort | Sort by **Updated at** (default), **Created at**, **Title**, or **Projects**. Use the arrow button next to it to sort ascending or descending. |
| Display mode | Switch between cards (default) and a list. |
| **Import** | Creates a course from a file. See [Import a course](#Import-a-course). |
| **Create&nbsp;Course** | Creates a new, empty course. |

Cards show a **Published** or **Draft** badge, the title, the summary, and counts for pages and projects. The list view has the columns **ID**, **Course**, **Status**, **Pages**, **Projects**, **Annotators**, **Updated at**, **Created by**, and **Actions**.

Click a card or row to open the course in the builder. You can also open the actions menu (or right-click) for these options:

| Action | Description |
| --- | --- |
| **Configure** | Opens the course **Settings** tab. |
| **Preview** | Opens the course preview on its own page in the current browser tab. See [Preview a course](#Preview-a-course). |
| **Take Course** | Opens the course as an annotator sees it, with progress saved. Available only for published courses. |
| **View Associated Projects** | Opens the **Projects** tab. See [Require courses for a project](courses_assign). |
| **View Annotators Progress** | Opens the **Results** tab. See [Review annotator progress and quiz answers](courses_learners). |
| **Publish** or **Unpublish** | Publishes a draft, or unpublishes a published course. |
| **Duplicate** | Copies the course. |
| **Delete** | Deletes the course. |

## Create a course

1. On the **Courses** page, click **Create Course**.
2. If you are viewing **All Courses**, select a **Workspace** and click **Create course**. If you are viewing a workspace, the course is created in that workspace right away.

Label Studio creates a draft named **Untitled Course** and opens it in the **Editor** tab. A course must belong to a workspace, and you can only select workspaces that you can manage. A course can only be assigned to projects in its own workspace.

To rename the course, click the pencil button (**Edit course title**) next to the title at the top of the page, type a new title, and press **Enter** or click outside the field. Press **Esc** to discard the change. If you clear the title, the previous title is kept. A title can have up to 255 characters. Changes save automatically, and the status next to the title shows **Saving…**, **Saved**, **Save failed**, or **Unsaved changes**.

## Import a course

You can create a course from a file that was exported from Label Studio.

1. On the **Courses** page, click **Import**.
2. Drag a file into the window, or click **Browse files**. Use a `.json` file up to 10 MB, or a `.zip` file up to 1 GB. A `.zip` file contains the course and its media.
3. Select a **Workspace**.
4. Click **Import**.

The imported course is created as an unpublished draft.

## Build the course content

The **Editor** tab has two parts: an outline of modules and pages on the left, and the page editor on the right.

![Course builder showing modules, pages, and content blocks](/images/courses/course-builder.png)

A new course starts with **Module 1**, which contains one page.

### Modules and pages

| To do this | Do this |
| --- | --- |
| Add a module | Click **Add Module**. |
| Add a page | Click **Add Page** in the module. |
| Rename a module or page | Edit its title in the outline. New items are named **Module N** and **Page N** by default. |
| Move a module or page | Open its options menu and select **Move up** or **Move down**. |
| Duplicate a module or page | Open its options menu and select **Duplicate**. The copy is named with **(copy)** after the original title. |
| Copy a link to a page | Open the page options menu and select **Copy link to page**. |
| Delete a module or page | Open its options menu and select **Delete module** or **Delete page**. |

A module must keep at least one page, and a course must keep at least one module, so the delete option is unavailable for the last one.

Annotators and reviewers see pages in the order shown in the outline. They do not see module names; they see a list of page titles.

### Page content

Each page has a **Page title**, an optional **Page summary**, and a content area. Click in the content area and type to add text. Type `/` to open a menu of block types.

| Block | Description |
| --- | --- |
| Text blocks | Paragraphs, headings, lists, quotes, code, tables, and dividers. |
| **Image**, **Video**, **Audio**, **File** | Upload a file, or paste a URL. |
| **YouTube Video** | Embeds a YouTube video. |
| **Callout** | Highlights important information. |
| **Quiz** | Adds a quiz block. See [Add quizzes to a course](courses_quizzes). |

To work with a block, use the handle to its left. The block menu includes **Duplicate**, **Copy block**, **Paste block**, **Copy to page**, **Move to page**, **Colors**, and **Delete**.

#### Media

Images, audio, video, and files that you upload are stored with the course. If you paste a URL, the media stays at its original location, and the editor shows a banner such as **1 media item lives outside this course.** Click **Import** (or **Import to course** in the toolbar) to copy the file into the course so that it does not depend on an external site.

!!! info
    Linking media from external cloud storage, such as a connected Amazon S3, Google Cloud Storage, or Azure Blob Storage bucket, isn't currently supported in courses. Upload your media files to the course instead.

### Autosave and shared editing

Edits are saved automatically. If saving fails, a banner appears with a **Reload** button.

When someone is editing a page, other people who open it see it as read-only, with a message that names the person editing. Click **Take Over** to start editing. The other person's unsaved changes on that page are discarded.

#### Version history

Label Studio keeps a history of your course content, so you can look at an earlier version and bring it back.

To open it, click the **Course actions** menu in the course and select **Show version history**. The **Version History** panel opens next to the editor. To close it, select **Hide version history**.

The panel starts with the current draft, followed by earlier entries from newest to oldest:

| Entry | Description |
| --- | --- |
| **Current&nbsp;draft** | Your live draft. If the course is published and has no unpublished changes, this entry is named **Latest version**. |
| Editing&nbsp;sessions | A time range with the number of saves and who made them. A session that is still going shows **In progress**. Expand a session to see its individual saves. When several saves of a page fall in the same time slot, only the newest one can be selected. The older ones are indented under it and show the same state. |
| Published&nbsp;versions | Each time you publish or republish, a version is recorded. The live one is **Published version**, and earlier ones are **Previously published**. |
| Named&nbsp;versions | Versions you named. They also appear in a **Named versions** list at the bottom of the panel, together with **Before restore** versions. |
| **Recently&nbsp;deleted** | A separate list of pages deleted in about the last 30 days. Click **Restore** next to a page to bring it back. |

If the list is long, click **Load Earlier…** to see older entries.

##### Look at a version

Click an entry to view it. It opens read-only in the **Editor** tab, with the message "Viewing a past version" and "Read-only. Your live draft isn't changed until you restore." Click **Back to Draft** to return to editing. The **Projects**, **Results**, and **Settings** tabs always show the live course.

##### Name a version

A named version works like a bookmark or checkpoint of your course. Use it to mark a state that you may want to come back to, such as before a large rewrite or right after a review. Named versions are never removed automatically, unlike the automatic saves between them. See [How long versions are kept](#How-long-versions-are-kept).

To name a version, open the menu on an editing session and select **Name This Version**. Enter a **Version name** and click **Save**. To change the name later, open the menu on the named version and select **Rename**.

##### Restore a version

1. Select a version, and click **Restore This Version**. You can also open the menu on an entry and select **Restore This Version**. On an editing session, the menu item is **Restore End of Session**.
2. To bring back only the page you are viewing, click **Restore This Page Only**. This is also available in the menu on a single save.
3. In the confirmation window, review how many **Pages added**, **Pages changed**, and **Pages removed** the restore causes. A full restore also shows **Modules added** and **Modules removed**.
4. Click **Restore Version** (or **Restore Page**).

Before restoring, Label Studio saves your current draft as a **Before restore** version, so you can return to it. A restore changes the modules and pages in your draft. It doesn't publish anything: annotators and reviewers keep seeing the published course until you publish or republish. On a published course, the restore appears as **Unpublished changes**.

!!! note
    If the restore removes a module that annotators have progress on, the confirmation window warns you how many annotators are affected, and their progress on that module is deleted.

##### Delete a named or before-restore version

Open the menu on the version and select **Delete**. In the **Delete this version?** window, click **Delete Version**. Deleting can't be undone. It doesn't change the course content, your draft, or other versions. Published versions can't be deleted.

##### How long versions are kept

Named versions are the checkpoints of your course, so Label Studio keeps them until you delete them. Automatic saves are different: the older they get, the fewer of them Label Studio keeps. To keep an exact state of your course for good, name that version.

| Version type | How long it is kept |
| --- | --- |
| Named versions | Until you delete them. |
| **Before restore** versions | Until you delete them. |
| Published versions | Always. You can't delete them. |
| Automatic saves | Fewer are kept as they get older, as shown in the following table. |

Label Studio reduces automatic saves on this schedule:

| Age of the save | What is kept |
| --- | --- |
| Up to 30 minutes | Every save. |
| Up to 1 day | About one save per minute. |
| Up to 1 week | About one save per hour. |
| Up to 1 month | About one save per day. |
| Older than 1 month | About one save per month. |

For each page, Label Studio keeps the last save in each time slot and removes the others when the slot ends. The panel lists only the saves that are kept.

If you open an automatic save that was removed while the panel was open, the editor area shows **This version is no longer available.** with a **View Nearest Version** button, next to **Back to Draft**. Click **View Nearest Version** to open the closest remaining version. The same button appears in the restore confirmation window if the version disappears before you restore it.

## Configure the course

Open the **Settings** tab to change course-wide settings. Each section has its own **Save** button, and a dot on the tab warns you about unsaved changes. Settings in this tab are not saved automatically. If you switch to another tab with unsaved changes, the **You have unsaved settings changes.** window asks you to **Stay**, **Discard** the changes, or **Save & switch**.

### General Settings

<table>
  <thead>
    <tr>
      <th style="width: 20%;">Setting</th>
      <th>Description</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><b>Workspace</b></td>
      <td>The workspace that the course belongs to. You can't change it while the course is assigned to projects. Unassign the course from its projects first.</td>
    </tr>
    <tr>
      <td><b>Course summary</b></td>
      <td>An optional description shown to annotators.</td>
    </tr>
    <tr>
      <td><b>Estimated duration</b></td>
      <td>A number plus a unit (<b>Minutes</b>, <b>Hours</b>, <b>Days</b>, or <b>Weeks</b>). Annotators see it in the course introduction. Leave it empty to hide it. The minimum is 1.</td>
    </tr>
  </tbody>
</table>

### Appearance

<table>
  <thead>
    <tr>
      <th style="width: 20%;">Setting</th>
      <th>Description</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><b>Course color</b></td>
      <td>One of 10 preset colors. The default is white.</td>
    </tr>
    <tr>
      <td><b>Header image</b></td>
      <td>Click <b>Upload header image</b> to add an image to the course introduction, then <b>Update header image</b> or <b>Remove</b> to change it. A size of 1024 × 320 px (16:5) is recommended. Image changes apply immediately, without clicking <b>Save</b>.</td>
    </tr>
  </tbody>
</table>

### Access & Visibility

This section controls which roles must complete the course and how annotators can open it. See [Require courses for a project](courses_assign).

## Preview a course

A preview shows your draft course the way annotators and reviewers see it, without saving any progress. It opens in a new browser window, so you can keep the editor open next to it.

1. In the course, click **Preview** in the page header, next to **Publish** or **Republish**. The button is available on every tab of the course.
2. Label Studio saves the edits that are still pending in the editor, then opens the preview in a new browser window.

If you open the preview from the **Editor** tab, it starts on the page you are editing. From the other tabs, it starts on the first page.

If your browser blocks the new window, Label Studio shows **Allow pop-ups to open the preview**. Allow pop-ups for the site and click **Preview** again. If the pending edits can't be saved, you see **Failed to save editor changes before preview. Please try again.** and the preview doesn't open.

In the preview window:

- The header shows the course title and "Preview — progress is not saved".
- The preview always shows your current draft, including unpublished changes. It doesn't show the published version, and it doesn't show an older version that you are viewing in the version history.
- You can open any page at any time, with **Previous** and **Next** or the page list. Nothing is locked.
- Quizzes are scored in your browser. Attempt limits, retry cooldowns, the out-of-attempts dialog, and the requirement to pass a quiz before moving on are not enforced. The button on the last page is disabled, because a preview never completes the course.
- Nothing is saved. If you reload the window, quiz answers and results are cleared.
- To close the preview, close the browser window. Your course isn't changed.

![Course preview showing the notice that progress is not saved](/images/courses/course-preview.png)

You can also click **Preview** in the actions menu on the **Courses** page. This opens the same preview on its own page in the current browser tab instead of a new window. To go back, use the course title in the breadcrumb at the top of the page, or your browser's back button.

To take a published course the way an annotator does, with progress saved, open the actions menu on the **Courses** page and click **Take Course**. This option is disabled until the course is published. Annotators and reviewers always see the published version of a course, not the draft. For what they see, read [Annotator experience](courses_learner_experience).

## Publish a course

Annotators and reviewers can't see a course until you publish it.

1. Open the course and click **Publish**.
2. In the **Publish** window, review the notice and click **Publish**.

![Publish dialog for a course](/images/courses/course-publish.png)

The notice depends on where the course is used:

- If the course is assigned to projects, it warns that annotators and reviewers on live projects may be blocked until they complete the course.
- If the course isn't assigned to any project, publishing makes it available but doesn't require it of anyone until you add projects.

If the course doesn't have a workspace yet, Label Studio asks you to assign one before it can be published.

### Edit a published course

You can keep editing a published course. The editor shows an **Unpublished changes** badge, and an orange dot on the **Editor** tab and on changed modules. Hover over the dot on the **Editor** tab to see who last made unpublished changes. Annotators and reviewers don't see these edits until you republish.

### Republish a course

When a published course has unpublished changes, the **Publish** button becomes **Republish**. The button is disabled until there is something to publish.

If no annotator has started the course, it republishes immediately. If annotators have started or completed it, the **Republish Course?** window opens.

If you changed only settings (not content), the window states that annotator progress is not affected. If you changed content, choose whether annotators must retake anything:

| Choice | What it does |
| --- | --- |
| **Keep annotator progress** | Makes your changes live without requiring a retake. Annotators keep their progress and see the updated content as they continue. Annotators who already completed the course see a **This Course Was Updated** notice that lists the updated pages for them to review. This is the default choice. |
| **Force annotators to retake the entire course** | Clears the progress of every annotator and resets their quizzes, so that all of them must complete the whole course again. You must type `retake` to confirm. The attempt history of earlier quiz attempts is kept, so you can still review it. |
| **Require retake of N changed module(s)** | Makes all your changes live. Annotators must retake the changed modules and the quizzes in them. Progress in other modules is unchanged. This option appears only when some, but not all, modules changed. |

The changed modules are the ones with unpublished edits and the ones that you marked as stale. To make annotators retake a module that you didn't edit, open its options menu in the outline and select **Mark as stale** (available on published courses). Marking a module as stale doesn't affect annotators until you republish and choose to require a retake.

Annotators who must retake content see their status change to **Requires Retake**. They are blocked from the project again until they finish. See [Review annotator progress and quiz answers](courses_learners).

### Unpublish a course

To unpublish a course, open the actions menu on the **Courses** page and click **Unpublish**, or open the **Course actions** menu in the course and select **Unpublish**. There is no confirmation. Annotator progress is kept. While the course is unpublished, it no longer blocks anyone on the projects where it is assigned, and it doesn't appear to annotators. Publish it again to restore this.

## Duplicate, export, and delete

### Duplicate a course

1. Open the course actions menu on the **Courses** page (or the **Course actions** menu in the course) and click **Duplicate**.
2. Select a **Workspace**, and click **Duplicate course**.

Label Studio creates an unpublished draft with **(copy)** added to the title and opens it. The copy doesn't include annotator progress.

### Export a course

1. Open the **Course actions** menu in the course and click **Export**.
2. In **Media to include**, select **Images**, **Audio and videos**, and **Other files**. All are selected by default. Audio and video files can make the download large.
3. Click **Export**.

If you clear all media types, you download a `.json` file. Otherwise you download a `.zip` file with the course and its media. Exports don't include annotator progress. You can import the file into a workspace with **Import**. See [Import a course](#Import-a-course).

### Delete a course

1. Open the actions menu on the **Courses** page, and click **Delete**. You can also open the **Course actions** menu in the course and select **Delete**.
2. Type `delete` to confirm, and click **Delete Course**.

Deleting a course can't be undone. You can't delete a course that is assigned to projects. On the **Courses** page, the **Delete** menu item is disabled and shows how many projects use the course (for example, **used by 3 projects**). In the course, the menu item reads **Delete (assigned to projects)** and is disabled. Remove the course from its projects first. See [Require courses for a project](courses_assign).

## Next steps

- [Add quizzes to a course](courses_quizzes)
- [Require courses for a project](courses_assign)
