import { Fragment, useRef, useState } from "react";
import { Listbox, Transition } from "@headlessui/react";
import { CheckIcon, ChevronUpDownIcon } from "@heroicons/react/20/solid";

// An option row is py-2 (16px) around one line of text, so its height follows the
// text size. The list's own py-1 adds 8px on top.
const TEXT_SIZES = {
  sm: { className: "text-sm", rowHeight: 36 }, // 16px padding + 20px line
  xs: { className: "text-xs", rowHeight: 32 }, // 16px padding + 16px line
};
const LIST_PADDING = 8;
// The tallest the list ever gets by default: anything longer scrolls inside it
// rather than stretching down the page. Callers can cap it to fewer rows with
// visibleOptions. Below MIN_LIST_HEIGHT of room it is worth flipping the list
// above the button, and VIEWPORT_GAP is the breathing room kept from the edge
// of the viewport.
const MAX_LIST_HEIGHT = 240;
const MIN_LIST_HEIGHT = 120;
const VIEWPORT_GAP = 8;

// How tall the list must be to show `rows` options, scrolling for the rest.
const heightForRows = (rows, rowHeight) => rows * rowHeight + LIST_PADDING;

// The list is positioned inside the page, so a scrolling ancestor (the app shell's
// <main overflow-y-auto>, a modal body, a scrolling panel) clips it, not the window.
// Measure against the nearest such ancestor, falling back to the viewport.
const clippingBounds = (el) => {
  const viewport = { top: 0, bottom: window.innerHeight };
  for (let node = el?.parentElement; node && node !== document.body; node = node.parentElement) {
    const { overflowY } = window.getComputedStyle(node);
    if (overflowY === "auto" || overflowY === "scroll" || overflowY === "hidden") {
      const rect = node.getBoundingClientRect();
      return {
        top: Math.max(viewport.top, rect.top),
        bottom: Math.min(viewport.bottom, rect.bottom),
      };
    }
  }
  return viewport;
};

export default function FilterListbox({
  options,
  value,
  onChange,
  disabled = false,
  optionsClassName = "w-full",
  buttonClassName,
  placeholder = "Select an option",
  // Show at most this many options at a time; the rest are reached by scrolling.
  visibleOptions,
  // Text size of the options: "sm" (default) or "xs".
  size = "sm",
}) {
  const { className: textClassName, rowHeight } = TEXT_SIZES[size] ?? TEXT_SIZES.sm;
  const listHeight = visibleOptions
    ? Math.min(MAX_LIST_HEIGHT, heightForRows(visibleOptions, rowHeight))
    : MAX_LIST_HEIGHT;
  // Find the selected option, or null if none is selected
  const selected = options.find((o) => o.value === value) || null;

  const wrapperRef = useRef(null);
  // Placement is measured when the button is clicked/focused, just before the list opens:
  // which side it drops on, and how tall it may be so it never runs off the viewport.
  const [placement, setPlacement] = useState({ openUp: false, maxHeight: listHeight });

  const calculatePlacement = () => {
    if (!wrapperRef.current) return;

    const rect = wrapperRef.current.getBoundingClientRect();
    const bounds = clippingBounds(wrapperRef.current);
    const spaceBelow = bounds.bottom - rect.bottom - VIEWPORT_GAP;
    const spaceAbove = rect.top - bounds.top - VIEWPORT_GAP;

    // Drop down by default. The list scrolls, so a short gap below is still usable:
    // only flip up when there is too little room below to show anything worthwhile
    // AND the space above is actually bigger.
    const flipBelow = Math.min(MIN_LIST_HEIGHT, listHeight);
    const openUp = spaceBelow < flipBelow && spaceAbove > spaceBelow;
    const available = openUp ? spaceAbove : spaceBelow;

    setPlacement({
      openUp,
      // Never taller than the room on that side, so the list always scrolls
      // inside the viewport instead of spilling past an edge.
      maxHeight: Math.max(0, Math.min(listHeight, available)),
    });
  };

  return (
    <Listbox
      value={selected}
      onChange={(option) => onChange(option.value)}
      disabled={disabled}
      // Not modal: Headless UI v2 otherwise locks page scrolling (and makes the page inert) while the list is open,
      // and the lock can be left behind when the list unmounts open (a filter panel closing, a page change).
      modal={false}
    >
      <div className="relative w-full" ref={wrapperRef}>
        <Listbox.Button
          className={
            buttonClassName ??
            "w-full cursor-default rounded-lg border border-gray-300 bg-white py-2 pl-4 pr-10 text-left text-sm shadow-sm transition focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          }
          onClick={calculatePlacement}
          onFocus={calculatePlacement}
        >
          <span
            className={`block truncate ${
              selected ? "text-gray-700" : "text-gray-400"
            }`}
          >
            {selected ? selected.label : placeholder}
          </span>

          <span className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
            <ChevronUpDownIcon className="h-4 w-4 text-gray-500" />
          </span>
        </Listbox.Button>

        <Transition
          as={Fragment}
          leave="transition ease-in duration-100"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <Listbox.Options
            style={{ maxHeight: placement.maxHeight, scrollbarWidth: "thin" }}
            className={`absolute left-0 z-[9999] ${
              placement.openUp ? "bottom-full mb-1" : "top-full mt-1"
            } w-full ${
              optionsClassName
            } overflow-y-auto overscroll-contain rounded-md bg-white py-1 shadow-lg ring-1 ring-black/5 border border-gray-100 focus:outline-none ${textClassName}`}
          >
            {options.map((option, idx) => (
              <Listbox.Option
                key={idx}
                value={option}
                className={({ active }) =>
                  `relative cursor-pointer select-none py-2 px-4 transition-colors ${
                    active
                      ? "bg-blue-50 text-blue-900"
                      : "text-gray-700"
                  }`
                }
              >
                {({ selected }) => (
                  <>
                    <span
                      className={`block line-clamp-2 pr-5 ${
                        selected
                          ? "font-medium text-blue-700"
                          : "font-normal"
                      }`}
                    >
                      {option.label}
                    </span>

                    {selected && (
                      <span className="absolute inset-y-0 right-0 flex items-center pr-3 text-blue-600">
                        <CheckIcon
                          className="h-4 w-4"
                          aria-hidden="true"
                        />
                      </span>
                    )}
                  </>
                )}
              </Listbox.Option>
            ))}
          </Listbox.Options>
        </Transition>
      </div>
    </Listbox>
  );
}