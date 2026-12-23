import { observer } from "mobx-react";
import { getRoot } from "mobx-state-tree";
import { Button, Tooltip } from "@humansignal/ui";
import styles from "./Paragraphs.module.css";
import { FF_NER_SELECT_ALL, isFF } from "../../../utils/feature-flags";
import { IconPause, IconPlay, IconLsLabeling } from "@humansignal/icons";
import { useRef, useCallback, useEffect, useState } from "react";

export const formatTime = (seconds) => {
  if (isNaN(seconds)) return "";

  // Round once, before splitting, so 59.6 seconds reads 00:01:00 and not 00:00:60
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainingSeconds = total % 60;

  const formattedHours = String(hours).padStart(2, "0");
  const formattedMinutes = String(minutes).padStart(2, "0");
  const formattedSeconds = String(remainingSeconds).padStart(2, "0");

  return `${formattedHours}:${formattedMinutes}:${formattedSeconds}`;
};

export const Phrases = observer(({ item, playingId, activeRef, setIsInViewPort, hasSelectedLabels }) => {
  const [animationKeyFrame, setAnimationKeyFrame] = useState(null);
  const [seek, setSeek] = useState(0);
  const [isSeek, setIsSeek] = useState(null);
  const cls = item.layoutClasses;
  const withAudio = !!item.audio;
  let observer;

  const phraseRefs = useRef([]);

  // Helper function to calculate phrase timing with fallback to audio duration
  const getPhraseTiming = useCallback(
    (phrase) => {
      if (!phrase) return { start: 0, end: 0, duration: 0 };

      const start = phrase.start ?? 0;
      let end;

      if (phrase.end !== undefined) {
        end = phrase.end;
      } else if (phrase.duration !== undefined) {
        end = start + phrase.duration;
      } else if (start !== 0) {
        // If no end or duration, default to audio duration
        end = item.audioDuration || start;
      } else {
        end = 0;
      }

      const duration = end - start;

      return { start, end, duration };
    },
    [item.audioDuration],
  );

  // default function to animate the reading line
  const animateElement = useCallback(
    (element, start, duration, isPlaying = true) => {
      if (!element || !item.contextscroll) return;

      const _animationKeyFrame = element.animate([{ top: `${start}%` }, { top: "100%" }], {
        easing: "linear",
        duration: duration * 1000,
      });

      if (isPlaying) _animationKeyFrame.play();
      else _animationKeyFrame.pause();

      setAnimationKeyFrame(_animationKeyFrame);
    },
    [animationKeyFrame, setAnimationKeyFrame],
  );

  // this function is used to animate the reading line when user seek audio
  const setSeekAnimation = useCallback(
    (isSeeking) => {
      if (!item.contextscroll) return;

      const phrase = item._value[playingId];
      const { start, end, duration } = getPhraseTiming(phrase);
      const seekDuration = end - seek.time;
      const startValue = 100 - (seekDuration * 100) / duration;

      if (startValue > 0 && startValue < 100)
        animateElement(activeRef.current?.querySelector(".reading-line"), startValue, seekDuration, seek.playing);
      else setIsSeek(isSeeking);
    },
    [seek, playingId, getPhraseTiming],
  );

  // useRef to get the reading line element
  const readingLineRef = useCallback(
    (node) => {
      if (observer) {
        observer.disconnect();
      }

      if (node !== null) {
        const phrase = item._value[playingId];
        const { duration } = getPhraseTiming(phrase);

        if (!isNaN(duration) && duration > 0) {
          animateElement(node, 0, duration, item.playing);
        }

        observer = new IntersectionObserver(
          (entries) => {
            setIsInViewPort(entries[0].isIntersecting);
          },
          {
            rootMargin: "0px",
          },
        );

        observer.observe(node);
      }
    },
    [playingId, getPhraseTiming],
  );

  useEffect(() => {
    if (!item.contextscroll) return;

    item.syncHandlers?.set("seek", (seek) => {
      item.handleSyncPlay(seek);
      setSeek(seek);
      setIsInViewPort(true);
    });

    return () => {
      observer?.disconnect();
    };
  }, []);

  // when user seek audio, the useEffect will be triggered and animate the reading line to the seek position
  useEffect(() => {
    setSeekAnimation(true);
  }, [seek]);

  // when user seek audio to a different playing phrase, the useEffect will be triggered and animate the reading line to the seek position
  useEffect(() => {
    if (!isSeek) return;

    setSeekAnimation(false);
  }, [playingId]);

  // when user click on play/pause button, the useEffect will be triggered and pause or play the reading line animation
  useEffect(() => {
    if (!item.contextscroll) return;

    if (item.playing) animationKeyFrame?.play();
    else animationKeyFrame?.pause();
  }, [item.playing]);

  useEffect(() => {
    // Scroll the active phrase into view and focus it when playingId changes
    if (isFF(FF_NER_SELECT_ALL) && phraseRefs.current[playingId]) {
      const element = phraseRefs.current[playingId];
      element?.focus?.();
    }
  }, [playingId]);

  if (!item._value) return null;

  const val = item._value.map((v, idx) => {
    const isActive = playingId === idx;
    const isPlaying = isActive && item.playing;
    const style = !isActive ? item.layoutStyles(v).inactive : item.layoutStyles(v);
    const classNames = [cls.phrase, styles.newUI];

    // Add extra padding class when select all button is present (FF_NER_SELECT_ALL)
    if (isFF(FF_NER_SELECT_ALL)) {
      classNames.push(styles.withSelectAllButton);
    }

    const isContentVisible = item.isVisibleForAuthorFilter(v);

    const withFormattedTime = (item) => {
      const phrase = item._value[idx];
      const { start, end } = getPhraseTiming(phrase);

      const startTime = formatTime(start);
      const endTime = formatTime(end);

      return `${startTime} - ${endTime}`;
    };

    if (withAudio) classNames.push(styles.withAudio);
    if (!isContentVisible) classNames.push(styles.collapsed);
    if (getRoot(item).settings.showLineNumbers) classNames.push(styles.numbered);

    // Add active phrase class when FF_NER_SELECT_ALL is enabled and phrase is active
    if (isFF(FF_NER_SELECT_ALL) && isActive) {
      classNames.push(styles.activePhrase);
    }

    // Define onClick handler based on feature flag
    const handlePhraseClick = isFF(FF_NER_SELECT_ALL) ? () => item.seekToPhrase(idx) : undefined;

    return (
      <div className={styles.phraseContainer}>
        {isContentVisible && !isNaN(v.start) && (
          <Button
            look="ghost"
            className={styles.playNewUi}
            aria-label={isPlaying ? "pause" : "play"}
            disabled={!withAudio}
            icon={isPlaying ? <IconPause /> : <IconPlay />}
            onClick={(e) => {
              e.stopPropagation();
              setIsInViewPort(true);
              if (withAudio) {
                item.play(idx);
              }
            }}
          />
        )}
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
        <div
          key={`${item.name}-${idx}`}
          ref={(el) => {
            phraseRefs.current[idx] = el;
            if (isActive && activeRef) activeRef.current = el;
          }}
          tabIndex={idx}
          data-testid={`phrase:${idx}`}
          className={classNames.join(" ")}
          style={style?.phrase}
          onClick={handlePhraseClick}
        >
          {isFF(FF_NER_SELECT_ALL) && (
            <Tooltip
              title={hasSelectedLabels ? "Label whole utterance" : "Select a label first to enable labeling"}
              placement="top"
            >
              <span className={styles.selectAllBtnWrapper}>
                <Button
                  size="small"
                  look="outlined"
                  variant="neutral"
                  disabled={!hasSelectedLabels}
                  className={styles.selectAllBtn}
                  aria-label={hasSelectedLabels ? "Label whole utterance" : "Label whole utterance (disabled)"}
                  onClick={(_e) => {
                    if (hasSelectedLabels) {
                      item.selectAndAnnotatePhrase?.(idx);
                    }
                  }}
                >
                  <IconLsLabeling />
                </Button>
              </span>
            </Tooltip>
          )}

          <span className={styles.titleWrapper} data-skip-node="true">
            <span className={cls?.name} style={style?.name}>
              {v[item.namekey]}
            </span>
            <span className={styles.time}>{withFormattedTime(item)}</span>
          </span>

          <span className={styles.wrapperText}>
            {isActive && (
              <span ref={readingLineRef} className={`${styles.readingLine} reading-line`} data-skip-node="true" />
            )}
            <span className={`${cls?.text}`}>{v[item.textkey]}</span>
          </span>
        </div>
      </div>
    );
  });

  return val;
});
