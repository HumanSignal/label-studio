import { forwardRef } from "react";
import { observer } from "mobx-react";
import { AnnotationPredictionIcon, ProhibitIcon, StarIcon } from "@humansignal/icons";
import { Avatar } from "@humansignal/ui";
import { Space } from "../../common/Space/Space";
import { cn } from "../../utils/bem";
import "./AnnotationTabs.prefix.css";

export const EntityTab = observer(
  forwardRef(
    ({ entity, selected, style, onClick, bordered = true, prediction = false, displayGroundTruth = false }, ref) => {
      const isUnsaved = (entity.userGenerate && !entity.sentUserGenerate) || entity.draftSelected;
      const infoIsHidden = entity.store.hasInterface("annotations:hide-info");

      return (
        <div
          ref={ref}
          data-annotation-id={entity.pk ?? entity.id}
          className={cn("entity-tab").mod({ selected, bordered }).toClassName()}
          style={style}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (onClick) onClick(entity, prediction);
          }}
        >
          <Space size="small">
            <Avatar
              size="medium"
              className={cn("entity-tab").elem("userpic").mod({ prediction }).toClassName()}
              showUsernameTooltip
              username={prediction ? entity.createdBy : null}
              user={infoIsHidden ? {} : (entity.user ?? { email: entity.createdBy })}
            >
              {prediction && <AnnotationPredictionIcon size={16} role="img" aria-label="Predictions" />}
            </Avatar>

            {!infoIsHidden && (
              <div className={cn("entity-tab").elem("identifier").toClassName()}>
                ID {entity.pk ?? entity.id} {isUnsaved && "*"}
              </div>
            )}

            {displayGroundTruth && entity.ground_truth && (
              <StarIcon
                className={cn("entity-tab").elem("ground-truth").toClassName()}
                aria-label="Ground Truth"
                role="img"
              />
            )}

            {entity.skipped && (
              <ProhibitIcon
                className={cn("entity-tab").elem("skipped").toClassName()}
                aria-label="Skipped"
                role="img"
              />
            )}
          </Space>
        </div>
      );
    },
  ),
);
