---
title: Add quizzes to a course
short: Add quizzes
type: guide
tier: enterprise
order: 0
order_enterprise: 393
meta_title: Add quizzes to a course
meta_description: Add quizzes to a course, choose question types and correct answers, and control passing scores, attempts, and retries.
section: "Train & Certify Annotators"
parent_enterprise: "courses"
---

!!! error Enterprise
    Courses are available in Label Studio Enterprise. For details, see [Courses permissions and availability](courses_permissions).

Quizzes check that annotators and reviewers understand your guidelines. A quiz is a content block that you add to any page of a course. You decide whether annotators must pass it to continue, and how many attempts they get. For an introduction to courses, see [Courses overview](courses).

## Add a quiz

1. Open the course and select the page in the **Editor** tab.
2. In the page content, type `/` and select **Quiz** ("Add a quiz question block").
3. Enter a **Quiz title**.
4. Write each question and set its correct answer, as described in [Question types](#Question-types).
5. Click the wrench button on the quiz block to open the settings, and adjust them as described in [Quiz settings](#Quiz-settings).

The new quiz starts with one question. A page can contain more than one quiz. Quizzes can be copied and duplicated like any other block.

![Quiz block with its settings expanded, showing Block Mode, Assessment Mode, Passing Score, Questions Per Attempt, Max Attempts, and Retry Cooldown, and the first question](/images/courses/course-quiz-settings.png)

## Question types

Select the type of each question from the type list on the question card. There are four question types. Changing the type of a question resets its choices and correct answers.

<table>
  <thead>
    <tr>
      <th style="width: 16%;">Question type</th>
      <th>How you set the correct answer</th>
      <th>What the annotator does</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><b>Single choice</b></td>
      <td>Under <b>Choices</b>, edit the options (the defaults are <b>Option 1</b> and <b>Option 2</b>). Select the radio button next to the one correct choice. Use <b>Add choice</b> to add more, and the delete button to remove one. At least one choice must remain. Turn on <b>Randomize order</b> to shuffle the choices for each annotator. To create a True/False question, use this type with two choices named <b>True</b> and <b>False</b>.</td>
      <td>Selects one choice.</td>
    </tr>
    <tr>
      <td><b>Multiple choice</b></td>
      <td>Under <b>Choices</b>, select the checkbox next to every correct choice. <b>Randomize order</b> is available.</td>
      <td>Selects any number of choices. The answer is correct only if the selection matches the correct set exactly.</td>
    </tr>
    <tr>
      <td><b>Ranking</b></td>
      <td>Under <b>Items</b>, enter the items <b>in the correct order</b>. Use <b>Add item</b> to add more. The order you author is the correct order.</td>
      <td>Sees the items shuffled and drags them into order. The order must match exactly.</td>
    </tr>
    <tr>
      <td><b>Column matching</b></td>
      <td>Under <b>Matching pairs</b>, fill in a left cell and a right cell for each row. Each row is one correct match. Use <b>Add pair</b> to add rows. After you switch to this type, the list starts empty.</td>
      <td>Sees the right column shuffled and drags the items to match the left column.</td>
    </tr>
  </tbody>
</table>

Each question also has these options:

- A text box for feedback, with the placeholder "Enter feedback to show to annotators when they answer incorrectly. Leave empty to hide." Annotators see this text when they answer the question incorrectly. Leave it empty to show no feedback.
- A **Question actions** menu with **Duplicate** and **Delete**. You can't delete the last question in a quiz.
- **Add question**, at the bottom of the quiz, to add another question.

A single choice or multiple choice question must have at least one correct answer. The editor shows "Mark at least one correct answer for this question." until you set one.

Questions are always answered by selecting or arranging options. Free-text answers are not supported.

## Quiz settings

Click the wrench button on the quiz block to expand or collapse its settings. When collapsed, the block shows a one-line summary, for example "Assessment · 100% to pass · Pass to continue".

The settings are arranged in two columns, in this order: **Block Mode** and **Assessment Mode** in the first row, **Passing Score** and **Questions Per Attempt** in the second row, and **Max Attempts** and **Retry Cooldown** in the third row. The **Show Score and Answers After Submit** toggle follows below.

| Setting | Options and range | Default | Description |
| --- | --- | --- | --- |
| **Block Mode** | **Assessment** or **Acknowledgment** | **Assessment** | **Assessment** scores annotator responses and can require passing to continue. **Acknowledgment** confirms agreement or completion without showing a score. Acknowledgment hides all the other settings. |
| **Assessment Mode** | **Must Pass** or **Practice** | **Must Pass** | **Must Pass** requires the annotator to pass. **Practice** lets annotators test their knowledge without a requirement to pass. Choosing **Practice** clears **Max Attempts** and **Retry Cooldown**. Assessment only. |
| **Passing Score** | 1 to 100 | 100 | The percentage of correct answers needed to pass. Enter a number only. The field shows a **%** suffix. Assessment only. |
| **Questions Per Attempt** | 1 or more, or empty for all | All | Leave empty to include every question. The field shows **All** when it is empty. When set, each attempt shows this many questions, chosen at random from the full set. A new random selection is drawn for each retry. Use the stepper buttons or type a number. Assessment only. |
| **Max Attempts** | 1 or more, or empty for unlimited | Unlimited | The number of attempts an annotator gets before they are out of attempts. The field shows **Unlimited** when it is empty. Use the stepper buttons or type a number. Available with **Must Pass**. See [When an annotator runs out of attempts](#When-an-annotator-runs-out-of-attempts). |
| **Retry Cooldown** | 0 or more minutes | 0 | After a failed attempt, annotators must wait this many minutes before they can submit again. Enter a number only. The field shows a **Minutes** suffix. **0** means no wait. Available with **Must Pass**. |
| **Show Score and Answers After Submit** | On or off | On | Highlights wrong answers and keeps the correct answers visible after an annotator submits. When it is off, annotators see only whether they passed. Assessment only. |

!!! note
    An annotator passes a must-pass quiz when their percentage of correct answers is equal to or higher than **Passing Score**. A question counts as correct only when the whole answer is correct. There is no partial credit within a question.

### Acknowledgment quizzes

Use an **Acknowledgment** quiz to confirm that annotators have read or agreed to something, such as a policy. The annotator answers the questions and clicks **Submit**. The quiz counts as passed only if every question is answered correctly. It doesn't show a score.

## What annotators experience

Annotators click **Submit answers** after answering every question. The button is disabled until each question has an answer. For the full view, including screenshots, see [Annotator experience](courses_learner_experience).

![Annotator taking a quiz](/images/courses/course-quiz-learner.png)

| Outcome | What the annotator sees |
| --- | --- |
| Passed | A **Congratulations!** banner. If **Show Score and Answers After Submit** is on, it includes the score, for example "You've successfully passed this quiz with **80%** (4 of 5 correct)". |
| Not passed, attempts remaining | "Not passed — score 60%. Review your answers and try again." The wrong questions are marked, with your feedback text. A **Try again** button starts a new attempt. If **Show Score and Answers After Submit** is off, annotators see only "Not passed." |
| Not passed, with a retry cooldown | A banner reads "You can retry this quiz in" followed by a countdown, and shows when the retry becomes available. The **Retry Quiz** button is disabled until the wait is over. When the wait ends, the banner reads "You can retry this quiz now". If attempts are limited, it also says how many attempts remain, for example "(2 attempts remaining)". |
| Out of attempts | A dialog titled **You didn't pass this course** that says they did not pass a required quiz within the allowed maximum number of attempts. |

![Annotator result after failing a quiz](/images/courses/course-quiz-failed.png)

## How quizzes affect course progress

Quizzes control how annotators move through the course and whether they can finish it.

- **Moving between pages.** An annotator can't go to the next page until every quiz on the current page is submitted. Must Pass quizzes must also be passed. The page shows "Complete all quizzes on this page to continue to the next page." A **Practice** quiz must be submitted once, but never needs to be passed.
- **Finishing the course.** An annotator can finish a course only after visiting all pages and passing all Must Pass and Acknowledgment quizzes. **Practice** quizzes are not required.
- **Accessing the project.** If the course is required for a project, an annotator who hasn't passed every required quiz stays blocked from the Data Manager, Label Stream, or Review Stream. See [Require courses for a project](courses_assign).

### When an annotator runs out of attempts

If an annotator uses all attempts on a must-pass quiz without passing, they can't submit it again, and their course status becomes **Failed**. The course isn't reset on its own. The annotator stays blocked from the project, and sees the **You didn't pass this course** dialog each time they return, until an administrator resets their progress. When you reset an annotator, they must retake the course, and they get a fresh set of attempts. Earlier attempts remain visible in the quiz answers.

To reset an annotator, see [Review annotator progress and quiz answers](courses_learners).

To avoid locking people out, leave **Max Attempts** empty, or set a generous limit, and use **Retry Cooldown** to slow down guessing instead.

### Preview and quizzes

In a course preview, quizzes are scored in your browser. Attempt limits, retry cooldowns, the out-of-attempts dialog, and the requirement to pass before moving on are not enforced, and nothing is saved. See [Preview a course](courses_create#Preview-a-course).

## Edit quizzes in a published course

Changes to a quiz are hidden from annotators and reviewers until you republish the course. When you republish, you can make annotators keep their progress, or retake the changed modules or the whole course, which resets their quizzes. See [Create a course](courses_create).
