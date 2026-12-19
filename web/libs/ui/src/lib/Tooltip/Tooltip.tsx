import {
  Children,
  cloneElement,
  type DetailedReactHTMLElement,
  forwardRef,
  type PropsWithChildren,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { type Align, alignElements } from "@humansignal/core/lib/utils/dom";
import { isDefined } from "@humansignal/core/lib/utils/helpers";
import { aroundTransition } from "@humansignal/core/lib/utils/transition";
import { setRef } from "@humansignal/core/lib/utils/unwrapRef";
import styles from "./Tooltip.module.css";
import clsx from "clsx";

export type TooltipProps = PropsWithChildren<{
  title: React.ReactNode;
  alignment?: Align;
  defaultVisible?: boolean;
  disabled?: boolean;
  style?: React.CSSProperties;
  children: React.ReactNode;
  interactive?: boolean;
  theme?: "light" | "dark";
  className?: string;
  /**
   * When true, keep the requested ``alignment`` and do not flip to the opposite
   * vertical side when the viewport has more space there (e.g. force bottom
   * tooltips to stay below the trigger).
   */
  disableAutoFlip?: boolean;
}>;

const TooltipInner = forwardRef(
  (
    {
      title,
      children,
      alignment,
      defaultVisible,
      disabled,
      style,
      interactive,
      theme = "dark",
      className,
      disableAutoFlip = false,
    }: TooltipProps,
    ref,
  ) => {
    const triggerElement = useRef<any>();
    const tooltipElement = useRef<HTMLDivElement>();
    const hideTimeoutRef = useRef<NodeJS.Timeout>();
    const [offset, setOffset] = useState({});
    const [visibility, setVisibility] = useState(defaultVisible ? "visible" : null);
    const [injected, setInjected] = useState(false);
    const requestedAlign = alignment ?? "top-center";
    const [align, setAlign] = useState(requestedAlign);

    const clearHideTimeout = () => {
      if (hideTimeoutRef.current) {
        clearTimeout(hideTimeoutRef.current);
        hideTimeoutRef.current = undefined;
      }
    };

    const calculatePosition = useCallback(() => {
      const parent = triggerElement.current as HTMLElement | null;
      const target = tooltipElement.current as HTMLElement | null;

      if (isDefined(parent) && isDefined(target)) {
        const {
          left,
          top,
          align: resultAlign,
        } = alignElements(parent, target, requestedAlign, 10, false, !disableAutoFlip);

        setOffset({ left, top });
        setAlign(resultAlign);
      }
    }, [requestedAlign, disableAutoFlip]);

    // The alignment's pointer margin can push the box past the viewport edge once it keeps its full width.
    // Corrects each placement once: re-measuring its own correction never settles when the box is wider than the
    // viewport or layout snaps it to whole pixels (zoomed frames), and loops until React aborts (#185).
    const clampedOffsetRef = useRef<object | null>(null);
    useLayoutEffect(() => {
      const target = tooltipElement.current;
      if (!target || !("left" in offset) || clampedOffsetRef.current === offset) return;
      const rect = target.getBoundingClientRect();
      const rightOverflow = Math.max(0, rect.right - document.documentElement.clientWidth);
      // A box wider than the viewport keeps its start visible.
      const overflow = rightOverflow ? Math.min(rightOverflow, rect.left) : Math.min(0, rect.left);
      if (!overflow) return;
      const clamped = { ...offset, left: (offset as { left: number }).left - overflow };
      clampedOffsetRef.current = clamped;
      setOffset(clamped);
    }, [offset, align]);

    const performAnimation = useCallback(
      (visible: boolean) => {
        if (tooltipElement.current) {
          aroundTransition(tooltipElement.current, {
            beforeTransition() {
              setVisibility(visible ? "before-appear" : "before-disappear");
            },
            transition() {
              if (visible) calculatePosition();
              setVisibility(visible ? "appear" : "disappear");
            },
            afterTransition() {
              setVisibility(visible ? "visible" : null);
              if (visible === false) setInjected(false);
            },
          });
        }
      },
      [injected, calculatePosition, tooltipElement],
    );

    const visibilityClasses = useMemo(() => {
      switch (visibility) {
        case "before-appear":
          return { [styles["before-appear"]]: true };
        case "appear":
          return { [styles.appear]: true, [styles["before-appear"]]: true };
        case "before-disappear":
          return { [styles["before-disappear"]]: true };
        case "disappear":
          return { [styles.disappear]: true, [styles["before-disappear"]]: true };
        case "visible":
          return { [styles.visible]: true };
        default:
          return visibility ? { [styles.visible]: true } : null;
      }
    }, [visibility]);

    const tooltip = useMemo(
      () =>
        injected ? (
          <div
            ref={(el: any) => setRef(tooltipElement, el)}
            className={clsx(
              styles.tooltip,
              visibilityClasses,
              {
                [styles[`tooltip_align_${align}`]]: true,
                [styles.tooltip_theme_light]: theme === "light",
              },
              className,
            )}
            style={{
              ...offset,
              ...style,
              ...(interactive ? { pointerEvents: "auto" } : {}),
            }}
            onMouseEnter={(_: any) => {
              if (interactive) {
                clearHideTimeout();
                setVisibility("visible");
                performAnimation(true);
              }
            }}
            onMouseLeave={(_: any) => {
              if (interactive) {
                clearHideTimeout();
                hideTimeoutRef.current = setTimeout(() => {
                  performAnimation(false);
                }, 300);
              }
            }}
            data-testid="tooltip"
          >
            <div className={styles.tooltip__body} data-testid="tooltip-body">
              {title}
            </div>
          </div>
        ) : null,
      [injected, align, offset, title, visibilityClasses, tooltipElement, performAnimation],
    );

    useEffect(() => {
      if (disabled === true && visibility === "visible") performAnimation(false);
    }, [disabled, visibility]);

    const child = Children.only(children) as DetailedReactHTMLElement<any, HTMLElement>;

    const needFallback = !!child.props.disabled;

    const onMouseEnter = (e: React.MouseEvent<HTMLDivElement>) => {
      if (disabled === true) return;
      setInjected(true);
      child.props.onMouseEnter?.(e);
    };
    const onMouseLeave = (e: React.MouseEvent<HTMLDivElement>) => {
      if (disabled === true) return;
      if (interactive) {
        clearHideTimeout();
        hideTimeoutRef.current = setTimeout(() => {
          performAnimation(false);
        }, 300);
      } else {
        performAnimation(false);
      }
      child.props.onMouseLeave?.(e);
    };

    const childRef = child.ref;
    const clone = cloneElement(child, {
      ...child.props,
      ref(el: any) {
        setRef(triggerElement, el);
        setRef(ref, el);
        setRef(childRef, el);
      },
      ...(!needFallback ? { onMouseEnter, onMouseLeave } : {}),
    });
    const element = needFallback ? (
      <span className={styles.wrapper} onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>
        {clone}
      </span>
    ) : (
      clone
    );

    useEffect(() => {
      if (injected) performAnimation(true);
      return () => {
        clearHideTimeout();
      };
    }, [injected, performAnimation]);

    return (
      <>
        {element}
        {createPortal(tooltip, document.body)}
      </>
    );
  },
);

export const Tooltip = forwardRef((props: TooltipProps, ref) => {
  const { children, ...rest } = props;
  const child = Children.only(children) as DetailedReactHTMLElement<any, HTMLElement>;

  if (!props.title) return child;

  if (!children || Array.isArray(children)) {
    throw new Error("Tooltip does accept a single child only");
  }

  return <TooltipInner {...rest} children={child} ref={ref} />;
});

Tooltip.displayName = "Tooltip";
