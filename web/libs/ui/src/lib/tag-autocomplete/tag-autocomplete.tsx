import React, {
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ForwardedRef,
} from "react";
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList } from "@humansignal/shad/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@humansignal/shad/components/ui/popover";
import { Badge, Spinner, Typography } from "@humansignal/ui";
import { IconPlus } from "@humansignal/icons";
import { cnm } from "../../utils/utils";
import { useTagAutocomplete } from "./use-tag-autocomplete";
import type { TagAutocompleteProps, NormalizedTagOption } from "./types";
import styles from "./tag-autocomplete.module.css";

export const TagAutocomplete = forwardRef(
  <T = string>(props: TagAutocompleteProps<T>, ref: ForwardedRef<HTMLSelectElement>) => {
    const {
      disabled = false,
      isLoading = false,
      name,
      placeholder,
      triggerClassName,
      size = "medium",
      contentClassName,
      tagClassName,
      renderTag,
      renderOption,
      dataTestid,
      commitOnBlur = false,
      allowCreate = false,
    } = props;
    // A press inside the suggestions moves the focus out of the field: that blur must not commit the text.
    const pressingSuggestion = useRef(false);

    // First, set up a ref to track the create tag callback
    const createTagCallbackRef = useRef<(() => void) | undefined>();

    const {
      selectedValues,
      isOpen,
      query,
      focusedTagIndex,
      filteredOptions,
      selectedOptions,
      inputRef,
      triggerRef,
      tagsContainerRef,
      tagRefs,
      setIsOpen,
      setQuery,
      selectOption,
      removeTag,
      setFocusedTagIndex,
      setHighlightedOptionIndex,
      handleKeyDown,
      handlePaste,
      commitText,
      focusInput,
      error,
    } = useTagAutocomplete({ ...props, createTagCallbackRef });

    // --- NEW: control cmdk selection so first item is always highlighted ---
    const [cmdkValue, setCmdkValue] = useState("");

    const getDefaultCmdkValue = useCallback(() => {
      // Default to first option if available, otherwise "create" option if shown
      if (filteredOptions.length > 0) return String(filteredOptions[0].value);
      // create option is appended after options, but can be default when no options exist
      const trimmed = query.trim();
      // Check if create option should be shown (inline logic)
      if (props.allowCreate && trimmed) {
        const exactMatch = filteredOptions.some((opt) => opt.label.toLowerCase() === trimmed.toLowerCase());
        if (!exactMatch) {
          return "create-tag-option";
        }
      }
      return "";
    }, [filteredOptions, props.allowCreate, query]);

    useEffect(() => {
      if (!isOpen) return;

      const next = getDefaultCmdkValue();
      setCmdkValue(next);

      if (next === "create-tag-option") {
        setHighlightedOptionIndex(filteredOptions.length);
      } else if (next) {
        setHighlightedOptionIndex(0);
      }
    }, [isOpen, getDefaultCmdkValue, filteredOptions.length, setHighlightedOptionIndex]);

    useEffect(() => {
      if (isOpen) return;
      setCmdkValue("");
    }, [isOpen]);
    // --- END NEW ---

    const handleInputChange = useCallback(
      (e: ChangeEvent<HTMLInputElement>) => {
        setQuery(e.target.value);
      },
      [setQuery],
    );

    const isOptionSelected = useCallback(
      (option: NormalizedTagOption<T>) => {
        return selectedValues.includes(option.value);
      },
      [selectedValues],
    );

    const highlightMatch = useCallback((text: string, query: string) => {
      if (!query.trim()) return text;

      const parts = text.split(new RegExp(`(${query})`, "gi"));
      return parts.map((part, index) =>
        part.toLowerCase() === query.toLowerCase() ? (
          <mark key={index} className={styles.highlight}>
            {part}
          </mark>
        ) : (
          <React.Fragment key={index}>{part}</React.Fragment>
        ),
      );
    }, []);

    const canCreateTag = useCallback(() => {
      // Only show create option if allowCreate is true and there's a query
      if (!props.allowCreate || !query.trim()) return false;
      // Check if query exactly matches an existing option
      const exactMatch = filteredOptions.some((option) => option.label.toLowerCase() === query.toLowerCase().trim());
      return !exactMatch;
    }, [props.allowCreate, query, filteredOptions]);

    const showCreateOption = canCreateTag();

    const commitTyped = () => {
      if (!commitOnBlur || !allowCreate || pressingSuggestion.current || !query.trim()) return false;
      commitText(query);
      return true;
    };

    const handleCreateTag = useCallback(() => {
      if (!query.trim()) return;

      const newValue = query.trim() as T;
      selectOption({ value: newValue, label: query.trim() });

      setQuery("");
      setIsOpen(false);
    }, [query, setQuery, setIsOpen, selectOption]);

    // Update the ref so the hook can access it
    createTagCallbackRef.current = showCreateOption ? handleCreateTag : undefined;

    const renderTagItem = useCallback(
      (option: NormalizedTagOption<T>, index: number) => {
        const handleRemove = () => removeTag(index);

        if (renderTag) {
          return <React.Fragment key={String(option.value)}>{renderTag(option, handleRemove)}</React.Fragment>;
        }

        return (
          <Badge
            key={String(option.value)}
            ref={(el) => {
              if (el) {
                tagRefs.current.set(index, el);
              } else {
                tagRefs.current.delete(index);
              }
            }}
            maxWidth={150}
            onClose={handleRemove}
            tabIndex={focusedTagIndex === index ? 0 : -1}
            className={cnm(
              "flex-shrink-0 group focus:ring-0 focus:ring-offset-0",
              {
                [styles.tagFocused]: focusedTagIndex === index,
                "opacity-60 cursor-not-allowed": disabled,
              },
              tagClassName,
            )}
            onKeyDown={handleKeyDown}
            data-testid={`tag-${option.value}`}
            data-tag="true"
            aria-label={`${option.label}, press Delete or Backspace to remove`}
          >
            {option.label}
          </Badge>
        );
      },
      [renderTag, removeTag, focusedTagIndex, disabled, tagClassName, handleKeyDown, tagRefs],
    );

    const renderOptionItem = useCallback(
      (option: NormalizedTagOption<T>, index: number) => {
        const selected = isOptionSelected(option);

        if (renderOption) {
          return (
            <CommandItem
              key={String(option.value)}
              value={String(option.value)}
              onSelect={() => selectOption(option)}
              disabled={option.disabled}
              onMouseEnter={() => {
                setHighlightedOptionIndex(index);
                setCmdkValue(String(option.value));
              }}
              className="rounded-4 text-neutral-content-subtle overflow-hidden p-1 outline-none group duration-150 ease-out data-[disabled=true]:opacity-50 data-[disabled=true]:cursor-not-allowed data-[disabled=true]:bg-transparent"
            >
              <div className="flex gap-2 w-full px-4 py-1 hover:bg-primary-emphasis-subtle hover:cursor-pointer group-focus-within:bg-primary-emphasis-subtle group-aria-selected:bg-primary-emphasis-subtle rounded-4 hover:data-[disabled=true]:bg-transparent hover:data-[disabled=true]:cursor-not-allowed duration-150 ease-out">
                {renderOption(option, selected)}
              </div>
            </CommandItem>
          );
        }

        return (
          <CommandItem
            key={String(option.value)}
            value={String(option.value)}
            onSelect={() => selectOption(option)}
            disabled={option.disabled}
            onMouseEnter={() => {
              setHighlightedOptionIndex(index);
              setCmdkValue(String(option.value));
            }}
            className="rounded-4 text-neutral-content-subtle overflow-hidden p-1 outline-none group duration-150 ease-out data-[disabled=true]:opacity-50 data-[disabled=true]:cursor-not-allowed data-[disabled=true]:bg-transparent"
          >
            <div className="flex gap-2 w-full px-4 py-1 hover:bg-primary-emphasis-subtle hover:cursor-pointer group-focus-within:bg-primary-emphasis-subtle group-aria-selected:bg-primary-emphasis-subtle rounded-4 hover:data-[disabled=true]:bg-transparent hover:data-[disabled=true]:cursor-not-allowed duration-150 ease-out">
              <span className="truncate">{highlightMatch(option.label, query)}</span>
            </div>
          </CommandItem>
        );
      },
      [isOptionSelected, renderOption, selectOption, setHighlightedOptionIndex, query, highlightMatch],
    );

    const combobox = (
      <Command
        shouldFilter={false}
        onKeyDown={handleKeyDown}
        className="!border-0 !bg-transparent !h-auto !overflow-visible !rounded-none"
        value={cmdkValue}
        onValueChange={(value) => {
          setCmdkValue(value);

          // Sync CMDK's selection back to our state
          if (value === "create-tag-option") {
            setHighlightedOptionIndex(filteredOptions.length);
          } else {
            const index = filteredOptions.findIndex((opt) => String(opt.value) === value);
            if (index >= 0) {
              setHighlightedOptionIndex(index);
            }
          }
        }}
      >
        <Popover
          open={isOpen}
          onOpenChange={(open) => {
            // A click outside closes the list before the field blurs, and closing clears the typed text.
            if (!open) commitTyped();
            setIsOpen(open);
          }}
        >
          <PopoverTrigger asChild disabled={disabled}>
            <div
              ref={triggerRef}
              className={cnm(
                styles.trigger,
                {
                  [styles.triggerOpen]: isOpen,
                  [styles.triggerDisabled]: disabled,
                },
                triggerClassName,
              )}
              data-size={size}
              data-testid={dataTestid ?? "tag-autocomplete-trigger"}
              // Prevent PopoverTrigger from toggling on click - we manage open state ourselves
              onClick={(e) => {
                // Stop the PopoverTrigger's default toggle behavior
                e.preventDefault();
                // Handle our custom click logic
                const target = e.target as HTMLElement;
                // Check if click was on a tag or its remove button
                if (target.closest('[data-tag="true"]')) {
                  return;
                }
                // Otherwise focus the input
                focusInput();
              }}
            >
              <div ref={tagsContainerRef} className={styles.tagsContainer} aria-label="Selected tags">
                {selectedOptions.map((option, index) => renderTagItem(option, index))}

                <input
                  ref={inputRef}
                  type="text"
                  className={styles.input}
                  value={query}
                  onChange={handleInputChange}
                  onPaste={handlePaste}
                  onBlur={() => {
                    if (commitTyped()) setIsOpen(false);
                  }}
                  onFocus={() => {
                    setFocusedTagIndex(null);
                    // Don't automatically open dropdown on focus - wait for user to type
                  }}
                  disabled={disabled}
                  placeholder={placeholder}
                  aria-label={placeholder || "Search tags"}
                  aria-autocomplete="list"
                  aria-expanded={isOpen}
                  aria-controls="tag-autocomplete-listbox"
                  data-testid="tag-autocomplete-input"
                />
              </div>
            </div>
          </PopoverTrigger>

          <PopoverContent
            align="start"
            className={cnm(
              "p-0 w-max inline-block max-w-[90vw] min-w-[200px] border border-neutral-border",
              contentClassName,
            )}
            data-testid="tag-autocomplete-dropdown"
            onPointerDownCapture={() => {
              pressingSuggestion.current = true;
              window.addEventListener("pointerup", () => setTimeout(() => (pressingSuggestion.current = false)), {
                once: true,
              });
            }}
            onOpenAutoFocus={(e) => {
              // Prevent popover from stealing focus from input
              e.preventDefault();
            }}
            onCloseAutoFocus={(e) => {
              // Prevent focus being forced elsewhere on close
              e.preventDefault();
            }}
          >
            <CommandList
              id="tag-autocomplete-listbox"
              // biome-ignore lint/a11y/useSemanticElements: This is a combobox pattern, not a traditional select
              role="listbox"
              aria-label="Available options"
              className="bg-neutral-background rounded-md"
            >
              {isLoading ? (
                <div className={styles.loadingContainer}>
                  <Spinner size="small" />
                </div>
              ) : (
                <>
                  {filteredOptions.length === 0 && !showCreateOption && <CommandEmpty>No options found.</CommandEmpty>}

                  <CommandGroup>{filteredOptions.map((option, index) => renderOptionItem(option, index))}</CommandGroup>

                  {showCreateOption && (
                    <CommandItem
                      value="create-tag-option"
                      onSelect={handleCreateTag}
                      className={cnm(
                        "rounded-4 text-neutral-content-subtle overflow-hidden p-1 outline-none group duration-150 ease-out",
                        {
                          [styles.createOptionWithBorder]: filteredOptions.length > 0,
                        },
                      )}
                      onMouseEnter={() => {
                        setHighlightedOptionIndex(filteredOptions.length);
                        setCmdkValue("create-tag-option");
                      }}
                      data-testid="tag-autocomplete-create-option"
                    >
                      <div className="flex items-center gap-2 w-full px-4 py-1 hover:bg-primary-emphasis-subtle hover:cursor-pointer group-focus-within:bg-primary-emphasis-subtle group-aria-selected:bg-primary-emphasis-subtle rounded-4 duration-150 ease-out">
                        <IconPlus className={styles.createIcon} />
                        <span>
                          Add "
                          <strong className="inline-block max-w-[200px] truncate align-bottom">{query.trim()}</strong>"
                          tag
                        </span>
                      </div>
                    </CommandItem>
                  )}
                </>
              )}
            </CommandList>
          </PopoverContent>
        </Popover>

        {error && (
          <Typography variant="body" size="small" className="text-negative-content mt-tight" role="alert">
            {error}
          </Typography>
        )}

        {/* Hidden select for form integration */}
        <select
          ref={ref}
          name={name}
          multiple
          value={selectedValues.map(String)}
          disabled={disabled}
          className={styles.hiddenSelect}
          onChange={() => {}}
          aria-hidden="true"
          tabIndex={-1}
        >
          {selectedOptions.map((option) => (
            <option key={String(option.value)} value={String(option.value)}>
              {option.label}
            </option>
          ))}
        </select>
      </Command>
    );

    return combobox;
  },
);

TagAutocomplete.displayName = "TagAutocomplete";
