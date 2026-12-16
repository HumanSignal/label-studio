import { flow, getRoot, getSnapshot, types, isAlive } from "mobx-state-tree";
import { DataStore, DataStoreItem } from "../../mixins/DataStore";
import { getAnnotationSnapshot } from "../../sdk/lsf-utils";
import { isDefined } from "../../utils/utils";
import { Assignee } from "../Assignee";
import { DynamicModel, registerModel } from "../DynamicModel";
import { CustomJSON } from "../types";
import { FF_DEV_2536, isFF } from "../../utils/feature-flags";
import { FF_DM_FAST_LOAD, isActive } from "@humansignal/core/lib/utils/feature-flags";
import { logLabelStreamDebug } from "@humansignal/core/lib/utils/streamDebugLog";

const SIMILARITY_UPPER_LIMIT_PRECISION = 1000;
const DM_USER_CHIP_FIELDS = ["annotators", "reviewers", "updated_by", "comment_authors"];
const DM_USER_CHIP_COUNT_FIELDS = {
  annotators_count: "annotators",
  reviewers_count: "reviewers",
  comment_authors_count: "comment_authors",
};
const DM_ANNOTATION_SUMMARY_FIELDS = ["annotations_results", "annotations_ids"];
const DM_PREDICTION_SUMMARY_FIELDS = ["predictions_results", "predictions_model_versions"];
export const create = (columns) => {
  const TaskModelBase = DynamicModel("TaskModelBase", columns, {
    ...(isFF(FF_DEV_2536) ? { comment_authors: types.optional(types.array(Assignee), []) } : {}),
    annotators: types.optional(types.array(Assignee), []),
    reviewers: types.optional(types.array(Assignee), []),
    annotations: types.optional(types.array(CustomJSON), []),
    predictions: types.optional(types.array(CustomJSON), []),
    drafts: types.frozen(),
    // Data Collection: the file of the latest submitted annotation, computed
    // server-side (null until something is submitted).
    submission: types.frozen(),
    source: types.maybeNull(types.string),
    was_cancelled: false,
    overlap_reached: types.maybeNull(types.boolean),
    overlap_reached_message: types.maybeNull(types.string),
    assigned_task: false,
    queue: types.optional(types.maybeNull(types.string), null),
    // annotation to select on rejected queue
    default_selected_annotation: types.maybeNull(types.number),
    allow_postpone: types.maybeNull(types.boolean),
    allow_skip: types.optional(types.maybeNull(types.boolean), true),
    unique_lock_id: types.maybeNull(types.string),
    updated_by: types.optional(types.array(Assignee), []),
    annotators_count: types.optional(types.maybeNull(types.number), 0),
    reviewers_count: types.optional(types.maybeNull(types.number), 0),
    comment_authors_count: types.optional(types.maybeNull(types.number), 0),
  }).actions((self) => ({
    mergeAnnotations(annotations) {
      // skip drafts, they'll be added later
      self.annotations = annotations
        .filter((a) => a.pk)
        .map((c) => {
          const existingAnnotation = self.annotations.find((ec) => ec.id === Number(c.pk));

          if (existingAnnotation) {
            // FIT-1660: Task reload can replace merged rows with API stubs while LSF still holds
            // fully hydrated in-memory annotations — prefer live serialized results over stale stubs.
            if (existingAnnotation.is_stub === true && typeof c.serializeAnnotation === "function") {
              try {
                const live = c.serializeAnnotation();
                if (Array.isArray(live) && live.length > 0) {
                  // FIT-1680: Keep userGenerate/sentUserGenerate from the freshly-fetched server
                  // snapshot. The in-memory LSF annotation still carries userGenerate=true and
                  // sentUserGenerate=true right after a Quick View submit (LSF never resets the
                  // local creation flag), and copying those here pins Controls.tsx into the
                  // "Submit" branch instead of the disabled "Update" button.
                  return {
                    ...existingAnnotation,
                    id: existingAnnotation.id,
                    pk: c.pk,
                    draftId: c.draftId,
                    result: live,
                    leadTime: c.leadTime,
                    is_stub: false,
                  };
                }
              } catch {
                // ignore serialization errors from detached nodes
              }
            }
            return existingAnnotation;
          }
          return {
            id: c.id,
            pk: c.pk,
            draftId: c.draftId,
            result: c.serializeAnnotation(),
            leadTime: c.leadTime,
            userGenerate: !!c.userGenerate,
            sentUserGenerate: !!c.sentUserGenerate,
          };
        });
    },

    updateAnnotation(annotation) {
      const existingAnnotation = self.annotations.find((c) => {
        return c.id === Number(annotation.pk) || c.pk === annotation.pk;
      });

      if (existingAnnotation) {
        Object.assign(existingAnnotation, getAnnotationSnapshot(annotation));
      } else {
        self.annotations.push(getAnnotationSnapshot(annotation));
      }
    },

    deleteAnnotation(annotation) {
      const index = self.annotations.findIndex((c) => {
        return c.id === Number(annotation.pk) || c.pk === annotation.pk;
      });

      if (index >= 0) self.annotations.splice(index, 1);
    },

    deletePrediction(prediction) {
      const index = self.predictions.findIndex((p) => {
        return p.id === Number(prediction.pk) || p.id === prediction.id || p.pk === prediction.pk;
      });

      if (index >= 0) self.predictions.splice(index, 1);
    },

    deleteDraft(id) {
      if (!self.drafts) return;
      const index = self.drafts.findIndex((d) => d.id === id);

      if (index >= 0) self.drafts.splice(index, 1);
    },

    loadAnnotations: flow(function* () {
      const annotations = yield Promise.all([getRoot(self).apiCall("annotations", { taskID: self.id })]);

      if (!isAlive(self)) return;

      self.annotations = annotations[0];
    }),
  }));

  const TaskModel = types.compose("TaskModel", TaskModelBase, DataStoreItem);
  const AssociatedType = types.model("AssociatedModelBase", {
    id: types.identifierNumber,
    title: types.string,
    workspace: types.optional(types.array(types.string), []),
  });

  registerModel("TaskModel", TaskModel);

  return DataStore("TasksStore", {
    apiMethod: "tasks",
    listItemType: TaskModel,
    associatedItemType: AssociatedType,
    properties: {
      totalAnnotations: 0,
      totalPredictions: 0,
    },
  })
    .actions((self) => ({
      loadTaskHistory: flow(function* (props) {
        const taskHistory = yield self.root.apiCall("taskHistory", props);

        if (!isAlive(self)) return [];

        if (!Array.isArray(taskHistory)) {
          return [];
        }

        return taskHistory.map((task) => ({
          taskId: task.taskId,
          annotationId: task.annotationId?.toString(),
        }));
      }),
      loadTask: flow(function* (taskID, { select = true } = {}) {
        if (!isDefined(taskID)) {
          console.warn("Task ID must be provided");
          return;
        }

        self.setLoading(taskID);

        // Pass label stream mode context to the backend API call
        const isLabelStream = getRoot(self).SDK?.mode === "labelstream";
        const taskParams = { taskID };
        if (isLabelStream) {
          taskParams.interaction = "labelstream";
        }
        // Lazy load annotations - use stubs for both label stream and quick view modes
        // Hydration happens in lsf-sdk.js when the annotation is selected
        taskParams.annotations_stub = true;
        // Django-style: GET /api/tasks/:id/?annotations_ordering=-id
        taskParams.annotations_ordering = "-id";

        const taskData = yield self.root.apiCall("task", taskParams);

        if (!isAlive(self)) return null;

        const taskStatusCode =
          taskData?.status ??
          taskData?.$meta?.status ??
          taskData?.status_code ??
          taskData?.response?.status ??
          taskData?.response?.status_code;

        if (taskStatusCode === 404) {
          self.finishLoading(taskID);
          getRoot(self).SDK.invoke("crash", {
            error: `Task ID: ${taskID} does not exist or is no longer available`,
            redirect: true,
          });
          return null;
        }

        if (!taskData || taskData.error) {
          self.finishLoading(taskID);
          return null;
        }
        const task = self.applyTaskSnapshot(taskData, taskID);

        if (select !== false) self.setSelected(task);

        self.finishLoading(taskID);

        return task;
      }),

      loadNextTask: flow(function* ({ select = true } = {}) {
        const taskData = yield self.root.invokeAction("next_task", {
          reload: false,
        });

        if (!isAlive(self)) return null;

        if (taskData?.$meta?.status === 404) {
          getRoot(self).SDK.invoke("labelStreamFinished");
          return null;
        }

        const responseStatus = taskData?.$meta?.status;

        if (!taskData || taskData.error || (responseStatus && responseStatus >= 400)) {
          return null;
        }

        const labelStreamModeChanged =
          self.selected && self.selected.assigned_task !== taskData.assigned_task && taskData.assigned_task === false;

        const task = self.applyTaskSnapshot(taskData);

        if (select !== false) self.setSelected(task);

        if (labelStreamModeChanged) {
          getRoot(self).SDK.invoke("assignedStreamFinished");
        }

        const isLabelStream = getRoot(self).SDK?.mode === "labelstream";
        if (isLabelStream && task) {
          logLabelStreamDebug({
            queue: task.queue,
            taskId: task.id,
            projectId: getRoot(self)?.SDK?.project?.id,
            userId: getRoot(self).LSF?.lsf?.user?.id,
            annotationId: getRoot(self).annotationStore.selected?.id,
          });
        }

        return task;
      }),

      /**
       * Load a single annotation by ID (for lazy loading - FIT-720)
       * @param {number} annotationID - The annotation ID to fetch
       * @returns {Promise<Object>} The full annotation data
       */
      loadAnnotation: flow(function* (annotationID) {
        const annotationData = yield self.root.apiCall("fetchAnnotation", { annotationID });

        if (!isAlive(self)) return null;

        return annotationData;
      }),

      applyTaskSnapshot(taskData, taskID) {
        let task;

        if (taskData && !taskData?.error) {
          const id = taskID ?? taskData.id;
          const snapshot = self.mergeSnapshot(id, taskData);

          task = self.updateItem(id, {
            ...snapshot,
            source: JSON.stringify(taskData),
          });
        }

        return task;
      },

      mergeSnapshot(taskID, taskData) {
        const task = self.list.find(({ id }) => id === taskID);
        const existingSnapshot = task ? getSnapshot(task) : null;
        const snapshot = existingSnapshot ? { ...existingSnapshot } : {};

        Object.assign(snapshot, taskData);

        if (existingSnapshot) {
          const preservedUserChipFields = new Set();

          for (const field of DM_USER_CHIP_FIELDS) {
            if (
              Array.isArray(existingSnapshot[field]) &&
              existingSnapshot[field].length > 0 &&
              Array.isArray(taskData?.[field]) &&
              taskData[field].length === 0
            ) {
              snapshot[field] = existingSnapshot[field];
              preservedUserChipFields.add(field);
            }
          }

          for (const [field, chipField] of Object.entries(DM_USER_CHIP_COUNT_FIELDS)) {
            if (
              preservedUserChipFields.has(chipField) &&
              (existingSnapshot[field] ?? 0) > 0 &&
              taskData?.[field] === 0
            ) {
              snapshot[field] = existingSnapshot[field];
            }
          }

          // Quick View loads task detail with annotations_stub=true (FIT-2170), which omits
          // DM list-level summary aggregates and returns empty strings for them. Preserve
          // existing DM column values (or derive fresh annotation IDs from stub entries) so
          // closing Quick View does not blank out Annotations Results / Annotation IDs / Predictions.
          if (isActive(FF_DM_FAST_LOAD)) {
            const hasAnnotations =
              (taskData?.total_annotations ??
                (Array.isArray(taskData?.annotations) ? taskData.annotations.length : undefined) ??
                existingSnapshot.total_annotations ??
                0) > 0;
            if (hasAnnotations) {
              for (const field of DM_ANNOTATION_SUMMARY_FIELDS) {
                if (taskData?.[field] === "") {
                  if (
                    field === "annotations_ids" &&
                    Array.isArray(taskData?.annotations) &&
                    taskData.annotations.length > 0
                  ) {
                    const derivedIds = taskData.annotations
                      .map((a) => a?.id)
                      .filter(isDefined)
                      .join(",");
                    if (derivedIds) {
                      snapshot[field] = derivedIds;
                      continue;
                    }
                  }
                  if (typeof existingSnapshot[field] === "string" && existingSnapshot[field].length > 0) {
                    snapshot[field] = existingSnapshot[field];
                  }
                }
              }
            }

            const hasPredictions =
              (taskData?.total_predictions ??
                (Array.isArray(taskData?.predictions) ? taskData.predictions.length : undefined) ??
                existingSnapshot.total_predictions ??
                0) > 0;
            if (hasPredictions) {
              for (const field of DM_PREDICTION_SUMMARY_FIELDS) {
                if (
                  taskData?.[field] === "" &&
                  typeof existingSnapshot[field] === "string" &&
                  existingSnapshot[field].length > 0
                ) {
                  snapshot[field] = existingSnapshot[field];
                }
              }
            }
          }
        }

        if (snapshot.predictions) {
          snapshot.predictions.forEach((p) => {
            p.created_by = (p.model_version?.trim() ?? "") || p.created_by;
          });
        }

        return snapshot;
      },

      unsetTask() {
        self.unset();
      },

      postProcessData(data) {
        const { total_annotations, total_predictions, similarity_score_upper_limit } = data;

        if (total_annotations !== null) self.totalAnnotations = total_annotations;
        if (total_predictions !== null) self.totalPredictions = total_predictions;
        if (!isNaN(similarity_score_upper_limit))
          self.similarityUpperLimit =
            Math.ceil(similarity_score_upper_limit * SIMILARITY_UPPER_LIMIT_PRECISION) /
            SIMILARITY_UPPER_LIMIT_PRECISION;
      },
    }))
    .preProcessSnapshot((snapshot) => {
      const { total_annotations, total_predictions, similarity_score_upper_limit, ...sn } = snapshot;

      return {
        ...sn,
        reviewers: (sn.reviewers ?? []).map((r) => ({
          id: r,
          annotated: false,
          review: null,
        })),
        totalAnnotations: total_annotations,
        totalPredictions: total_predictions,
        similarityUpperLimit: similarity_score_upper_limit,
      };
    });
};
