---
title: Courses overview
short: Courses overview
type: guide
tier: enterprise
order: 0
order_enterprise: 391
meta_title: Courses overview
meta_description: Train and assess annotators and reviewers with courses that they must complete before they can start working on a project.
section: "Train & Certify Annotators"
---

!!! error Enterprise
    Courses are available in Label Studio Enterprise. For details, see [Courses permissions and availability](courses_permissions).

Courses let you train and assess your annotators and reviewers before they start working on a project. You build a course once, add text, images, audio, video, and quizzes, and then require it for any project in the same workspace. Annotators and reviewers who must complete the course see it in place of the Data Manager, Label Stream, or Review Stream until they finish.

![Courses page with the course library in table view](/images/courses/courses-library.png)

## Key concepts

| Term | Description |
| --- | --- |
| **Course** | The unit you build, publish, and assign. A course contains one or more modules. It has its own title, summary, estimated duration, color, header image, and access settings. |
| **Module** | A group of pages inside a course. Changes are tracked per module, so when you republish a course you can require annotators to retake only the modules that changed. Every course has at least one module, and every module has at least one page. |
| **Page** | A single screen of course content. Annotators move through pages one at a time. |
| **Quiz** | An optional content block on a page that scores answers or collects an acknowledgment. A quiz can require annotators to pass before they continue. See [Add quizzes to a course](courses_quizzes). |
| **Assignment** | The link between a course and a project. A project can have several courses assigned. See [Require courses for a project](courses_assign). |
| **Annotator** | Anyone who takes a course. The Courses pages in Label Studio use this term for everyone who takes a course. On a project, these are the project's Annotators and Reviewers. |
| **Progress status** | The state of an annotator in a course: **Not Started**, **In Progress**, **Completed**, **Requires Retake**, or **Failed**. See [Review annotator progress and quiz answers](courses_learners). |

## Courses and Basic Pop-up instructions

Each project uses one instruction format for all of its roles. You choose it in the project's **Settings > Instructions** page.

| | Basic Pop-up | Courses |
| --- | --- | --- |
| Content | A simple text block with support for HTML and iframes. | Pages with text, images, video, and quizzes, organized in modules. |
| Assessment | None. | Quizzes with passing scores, limited attempts, and retry cooldowns. |
| Required to start working | No. | Yes, when the course is published and assigned to the project. |
| Progress tracking | None. | Progress per annotator, quiz scores, and quiz answers. |
| Reuse | Written separately for each project. | One course can be assigned to many projects. |

Use Basic Pop-up instructions when a short reference is enough. Use Courses when you need to confirm that people understand your guidelines before they label or review.

Switching a project to Courses never deletes your written instructions. Annotators and reviewers stop seeing them while Courses is on, and you can switch back at any time to restore them. For the steps, see [Require courses for a project](courses_assign).

## Draft and published courses

Every course is either a draft or published.

| | Draft | Published |
| --- | --- | --- |
| Badge in the course list | **Draft** | **Published** |
| Can be assigned to a project | Yes | Yes |
| Required of annotators and reviewers | No. A draft never blocks anyone, even when it is assigned. | Yes, according to the course's access settings. |
| What annotators and reviewers see | Nothing. | The version you last published, not your later edits. |
| Take Course | Not available. Use **Preview** to see the draft. | Available. |

After you publish a course, you can keep editing it. Your edits stay hidden from annotators and reviewers until you republish. When you republish a course that annotators have already started, you choose whether they keep their progress or retake some or all of the course. For details, see [Create a course](courses_create).

## Workflow

1. **[Create a course](courses_create).** Build modules and pages, then publish the course.
2. **[Add quizzes](courses_quizzes).** Check understanding with quizzes, and decide which ones annotators and reviewers must pass.
3. **[Require the course for a project](courses_assign).** Switch the project to the **Courses** instruction format and assign the course. Choose which roles must complete it.
4. **[Annotators complete the course](courses_learner_experience).** Annotators and reviewers work through the pages and quizzes. When they finish, they continue to the Data Manager, Label Stream, or Review Stream.
5. **[Review the results](courses_learners).** Track progress, read quiz answers, export results, and reset progress when an annotator needs another chance.

## Availability and permissions

Only people with the **Manage Courses** permission can see the Courses page in the left menu and create, edit, publish, and assign courses. Owners, Administrators, and Managers have it by default. An Owner can change this in the organization's role permissions. For details, including the optional **My Courses** page for annotators and reviewers, see [Courses permissions and availability](courses_permissions).
